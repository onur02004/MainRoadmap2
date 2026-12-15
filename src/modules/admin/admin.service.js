import { prisma } from "../../config/prisma.js";
import argon2 from "argon2";

const productInclude = {
  categoryRef: true,
  variants: true,
  images: { orderBy: [{ isPrimary: "desc" }, { sortOrder: "asc" }] },
  components: { orderBy: { sortOrder: "asc" } },
  bundleItems: { include: { includedVariant: { include: { product: { select: { id: true, name: true, slug: true, imageUrl: true } } } } }, orderBy: { id: "asc" } },
};

const makeSku = () => `pep-vit-${Math.random().toString(36).slice(2, 6).toLowerCase()}`;

function variantData(v) {
  return {
    name: v.name || "Standard",
    sku: v.sku || makeSku(),
    price: String(v.price),
    currency: "TRY",
    stock: Number(v.stock ?? 0),
    options: v.options || undefined,
  };
}

function imageRows(images = []) {
  const validImages = images.filter(image => image?.url);
  const requestedPrimaryIndex = validImages.findIndex(image => image.isPrimary === true);
  const primaryIndex = requestedPrimaryIndex >= 0 ? requestedPrimaryIndex : (validImages.length ? 0 : -1);

  return validImages.map((image, index) => ({
    url: image.url,
    altText: image.altText || null,
    sortOrder: index,
    // Exactly one image is primary. Never force the first image to remain primary
    // when the admin explicitly selects another image.
    isPrimary: index === primaryIndex,
  }));
}

export async function listProducts() {
  return prisma.product.findMany({ include: productInclude, orderBy: { createdAt: "desc" } });
}

export async function getProduct(id) {
  return prisma.product.findUnique({ where: { id }, include: productInclude });
}

export async function createProduct(data) {
  const { name, slug, description, type, status, availabilityStatus, complianceStatus, imageUrl, categoryId, label, details } = data;
  const variants = Array.isArray(data.variants) && data.variants.length
    ? data.variants
    : [{ name: "Standard", price: data.price, stock: data.stock, sku: data.sku, currency: data.currency }];
  if (!name || !slug || variants.some(v => v.price === undefined || v.price === null || v.price === "")) {
    throw new Error("Ürün adı, slug ve her varyant için fiyat zorunludur.");
  }
  const finalStatus = status ?? "DRAFT";
  const finalCompliance = complianceStatus ?? "UNREVIEWED";
  if (finalStatus === "PUBLISHED" && finalCompliance !== "APPROVED") {
    throw new Error("Compliance onayı olmayan ürün yayınlanamaz.");
  }
  const images = imageRows(data.images);
  return prisma.product.create({
    data: {
      name, slug, description, type: type ?? "STANDARD", status: finalStatus, availabilityStatus: availabilityStatus ?? "AVAILABLE",
      complianceStatus: finalCompliance, imageUrl: images.find(x => x.isPrimary)?.url || imageUrl || null,
      categoryId: categoryId || null, label: label || null,
      details: details ?? undefined,
      variants: { create: variants.map(variantData) },
      ...(images.length ? { images: { create: images } } : {}),
      ...(Array.isArray(data.bundleItems) && data.bundleItems.length ? { bundleItems: { create: data.bundleItems.map(item => ({ variantId: item.variantId, quantity: Math.max(1, Number(item.quantity) || 1), isOptional: Boolean(item.isOptional) })) } } : {}),
    },
    include: productInclude,
  });
}

export async function updateProduct(id, data) {
  const current = await prisma.product.findUnique({ where: { id }, include: { variants: true } });
  if (!current) throw new Error("Ürün bulunamadı.");
  const finalCompliance = data.complianceStatus ?? current.complianceStatus;
  const finalStatus = data.status ?? current.status;
  if (finalStatus === "PUBLISHED" && finalCompliance !== "APPROVED") {
    throw new Error("Compliance onayı olmayan ürün yayınlanamaz.");
  }

  const updateData = {};
  for (const key of ["name", "slug", "description", "type", "status", "availabilityStatus", "complianceStatus", "complianceNote", "categoryId", "label", "details"]) {
    if (Object.prototype.hasOwnProperty.call(data, key)) updateData[key] = data[key];
  }
  if (Object.prototype.hasOwnProperty.call(data, "images")) {
    const images = imageRows(data.images);
    updateData.imageUrl = images.find(x => x.isPrimary)?.url || null;
    updateData.images = { deleteMany: {}, ...(images.length ? { create: images } : {}) };
  } else if (Object.prototype.hasOwnProperty.call(data, "imageUrl")) {
    updateData.imageUrl = data.imageUrl;
  }
  if (data.complianceStatus === "APPROVED") updateData.reviewedAt = new Date();

  if (Array.isArray(data.bundleItems)) {
    updateData.bundleItems = { deleteMany: {}, ...(data.bundleItems.length ? { create: data.bundleItems.map(item => ({ variantId: item.variantId, quantity: Math.max(1, Number(item.quantity) || 1), isOptional: Boolean(item.isOptional) })) } : {}) };
  }

  if (Array.isArray(data.variants)) {
    const existingIds = new Set(current.variants.map(v => v.id));
    const updates = data.variants.filter(v => v.id && existingIds.has(v.id));
    const creates = data.variants.filter(v => !v.id || !existingIds.has(v.id));
    updateData.variants = {
      ...(updates.length ? { update: updates.map(v => ({ where: { id: v.id }, data: variantData(v) })) } : {}),
      ...(creates.length ? { create: creates.map(variantData) } : {}),
    };
  }

  return prisma.product.update({ where: { id }, data: updateData, include: productInclude });
}

// Keep historical cart/order references intact: product removal is a soft archive.
export async function archiveProduct(id) {
  const current = await prisma.product.findUnique({ where: { id } });
  if (!current) {
    const error = new Error("Ürün bulunamadı.");
    error.code = "P2025";
    throw error;
  }

  return prisma.product.update({
    where: { id },
    data: {
      status: "ARCHIVED",
      availabilityStatus: "DISCONTINUED",
    },
    include: productInclude,
  });
}

export async function listCategories() {
  return prisma.category.findMany({
    include: { _count: { select: { products: true } } },
    orderBy: { name: "asc" },
  });
}

export async function createCategory(data) {
  if (!data.name || !data.slug) throw new Error("Kategori adı ve slug zorunludur.");
  return prisma.category.create({
    data: { name: data.name, slug: data.slug, description: data.description, parentId: data.parentId || null },
  });
}

export async function updateCategory(id, data) {
  return prisma.category.update({
    where: { id },
    data: {
      ...(data.name !== undefined ? { name: data.name } : {}),
      ...(data.slug !== undefined ? { slug: data.slug } : {}),
      ...(data.description !== undefined ? { description: data.description } : {}),
      ...(data.isActive !== undefined ? { isActive: data.isActive } : {}),
      ...(data.parentId !== undefined ? { parentId: data.parentId } : {}),
    },
  });
}


// User administration
export async function listUsers() {
  return prisma.user.findMany({
    select: {
      id: true, email: true, firstName: true, lastName: true,
      accessLevel: true, status: true, createdAt: true, updatedAt: true,
      emailVerifiedAt: true,
    },
    orderBy: { createdAt: "desc" },
  });
}

export async function updateUser(id, data, actorId) {
  const current = await prisma.user.findUnique({ where: { id } });
  if (!current) throw new Error("Kullanıcı bulunamadı.");

  if (id === actorId && (
    (data.accessLevel !== undefined && data.accessLevel !== current.accessLevel) ||
    (data.status !== undefined && data.status !== current.status)
  )) {
    const error = new Error("Kendi rolünü veya hesap durumunu değiştiremezsin.");
    error.statusCode = 403;
    throw error;
  }

  const nextRole = data.accessLevel ?? current.accessLevel;
  const nextStatus = data.status ?? current.status;
  if (current.accessLevel === "ADMIN" && current.status === "ACTIVE" &&
      (nextRole !== "ADMIN" || nextStatus !== "ACTIVE")) {
    const activeAdmins = await prisma.user.count({
      where: { accessLevel: "ADMIN", status: "ACTIVE" },
    });
    if (activeAdmins <= 1) {
      const error = new Error("Son aktif admin hesabının yetkisi kaldırılamaz.");
      error.statusCode = 409;
      throw error;
    }
  }

  const updated = await prisma.user.update({
    where: { id },
    data: {
      ...(data.email !== undefined ? { email: data.email } : {}),
      ...(data.firstName !== undefined ? { firstName: data.firstName } : {}),
      ...(data.lastName !== undefined ? { lastName: data.lastName } : {}),
      ...(data.accessLevel !== undefined ? { accessLevel: data.accessLevel } : {}),
      ...(data.status !== undefined ? { status: data.status } : {}),
    },
    select: {
      id: true, email: true, firstName: true, lastName: true,
      accessLevel: true, status: true, createdAt: true, updatedAt: true,
      emailVerifiedAt: true,
    },
  });
  return updated;
}

export async function resetUserPassword(id, password) {
  const user = await prisma.user.findUnique({ where: { id }, select: { id: true } });
  if (!user) throw new Error("Kullanıcı bulunamadı.");
  const passwordHash = await argon2.hash(password, { type: argon2.argon2id });
  await prisma.user.update({ where: { id }, data: { passwordHash } });
  return { id };
}


export async function listMediaAssets() {
  return prisma.mediaAsset.findMany({ where: { isArchived: false }, orderBy: { createdAt: "desc" } });
}

export async function createMediaAsset(data) {
  return prisma.mediaAsset.create({ data });
}

export async function deleteMediaAsset(id) {
  return prisma.mediaAsset.update({ where: { id }, data: { isArchived: true } });
}
