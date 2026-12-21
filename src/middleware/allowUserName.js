import AppError from '../utils/appError.js';

// Exact account allow-list. This is enforced server-side for both page and API.
export const allowUserName = (...allowedNames) => (req, res, next) => {
  const actual = String(req.user?.user_name || '').trim().toLowerCase();
  const allowed = allowedNames.map((name) => String(name).trim().toLowerCase());
  if (!actual || !allowed.includes(actual)) {
    return next(new AppError('Bu kontrol paneline erişim izniniz yok.', 403));
  }
  return next();
};
