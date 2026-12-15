import { z } from "zod";
import {
  getPublishedProductsShort,
  getPublishedProductImage,
  getPublishedProductImageById,
} from "./products-short.service.js";

function isBase64Image(value) {
  return typeof value === "string" &&
    /^data:image\/(?:png|jpe?g|webp|gif|avif);base64,/i.test(value);
}

function getProductImage(product) {
  return product.images?.[0]?.url || product.imageUrl || null;
}

function getImageUrl(product) {
  const image = getProductImage(product);
  if (!image) return null;
  return isBase64Image(image)
    ? `/api/productsshort/${product.id}/image`
    : image;
}

export async function listProductsShort(req, res) {
  const limitValidation = z.coerce.number().int().min(1).max(30)
    .safeParse(req.query.limit ?? 15);
  const cursorValidation = req.query.cursor
    ? z.string().uuid().safeParse(req.query.cursor)
    : { success: true, data: null };

  if (!limitValidation.success || !cursorValidation.success) {
    return res.status(400).json({
      status: "error",
      message: "Ürün listeleme parametreleri geçersiz.",
    });
  }

  try {
    const result = await getPublishedProductsShort({
      limit: limitValidation.data,
      cursor: cursorValidation.data,
    });

    const products = result.products.map((product) => ({
      id: product.id,
      name: product.name,
      slug: product.slug,
      description: product.description,
      availabilityStatus: product.availabilityStatus,
      type: product.type,
      imageUrl: getImageUrl(product),
      category: product.category,
      label: product.label,
      categoryRef: product.categoryRef,
      variants: product.variants,
      images: product.images.map((image) => ({
        id: image.id,
        url: isBase64Image(image.url)
          ? `/api/productsshort/${product.id}/image/${image.id}`
          : image.url,
        altText: image.altText,
        isPrimary: image.isPrimary,
      })),
    }));

    // Product primary-image changes must be visible immediately after an admin save.
    res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate, proxy-revalidate");
    return res.status(200).json({
      status: "success",
      data: {
        products,
        pagination: {
          limit: limitValidation.data,
          hasMore: result.hasMore,
          nextCursor: result.nextCursor,
        },
      },
    });
  } catch (error) {
    console.error("Hafif ürün listesi yükleme hatası:", error);
    return res.status(500).json({
      status: "error",
      message: "Ürün listesi yüklenemedi.",
    });
  }
}

export async function getProductImageShort(req, res) {
  const idValidation = z.string().uuid().safeParse(req.params.id);
  if (!idValidation.success) return res.status(400).end();

  try {
    const product = await getPublishedProductImage(idValidation.data);
    if (!product) return res.status(404).end();

    const image = product.images?.[0]?.url || product.imageUrl || null;
    if (!isBase64Image(image)) return res.status(404).end();

    const match = image.match(
      /^data:(image\/(?:png|jpe?g|webp|gif|avif));base64,([A-Za-z0-9+/=\s]+)$/i
    );
    if (!match) return res.status(400).end();

    const mimeType = match[1].toLowerCase();
    const buffer = Buffer.from(match[2], "base64");
    if (!buffer.length || buffer.length > 10 * 1024 * 1024) return res.status(413).end();

    res.setHeader("Content-Type", mimeType);
    res.setHeader("Content-Length", buffer.length);
    res.setHeader("Content-Disposition", "inline");
    res.setHeader("X-Content-Type-Options", "nosniff");
    // This endpoint resolves the current primary image, so it must not be cached by URL.
    res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate, proxy-revalidate");
    return res.status(200).send(buffer);
  } catch (error) {
    console.error("Ürün görseli yükleme hatası:", error);
    return res.status(500).end();
  }
}

export async function getProductGalleryImageShort(req, res) {
  const productId = z.string().uuid().safeParse(req.params.id);
  const imageId = z.string().uuid().safeParse(req.params.imageId);
  if (!productId.success || !imageId.success) return res.status(400).end();

  try {
    const imageRecord = await getPublishedProductImageById(productId.data, imageId.data);
    if (!imageRecord || !isBase64Image(imageRecord.url)) return res.status(404).end();

    const match = imageRecord.url.match(
      /^data:(image\/(?:png|jpe?g|webp|gif|avif));base64,([A-Za-z0-9+/=\s]+)$/i
    );
    if (!match) return res.status(400).end();

    const mimeType = match[1].toLowerCase();
    const buffer = Buffer.from(match[2], "base64");
    if (!buffer.length || buffer.length > 10 * 1024 * 1024) return res.status(413).end();

    res.setHeader("Content-Type", mimeType);
    res.setHeader("Content-Length", buffer.length);
    res.setHeader("Content-Disposition", "inline");
    res.setHeader("X-Content-Type-Options", "nosniff");
    // This endpoint resolves the current primary image, so it must not be cached by URL.
    res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate, proxy-revalidate");
    return res.status(200).send(buffer);
  } catch (error) {
    console.error("Ürün galeri görseli yükleme hatası:", error);
    return res.status(500).end();
  }
}
