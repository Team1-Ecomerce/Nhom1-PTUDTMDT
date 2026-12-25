const jwt = require('jsonwebtoken');

const ROLE_NAMES = {
  CUSTOMER: 'Customer',
  WORKSHOP: 'Supplier',
  ADMIN: 'Admin'
};

function createAuthMiddleware({ db, jwtSecret }) {
  if (!jwtSecret) throw new Error('JWT_SECRET is required to initialize authentication.');

  function authenticate(request, response, next) {
    const [scheme, token] = String(request.headers.authorization || '').split(/\s+/);
    if (scheme !== 'Bearer' || !token) {
      return response.status(401).json({ error: 'Vui lòng đăng nhập để tiếp tục.' });
    }

    try {
      const claims = jwt.verify(token, jwtSecret, { algorithms: ['HS256'] });
      const user = db.prepare(`
        SELECT id, username, email, full_name, phone, company_name, role, status
        FROM users WHERE id = ?
      `).get(Number(claims.sub));
      if (!user || user.status !== 'active' || ROLE_NAMES[user.role] !== claims.role) {
        return response.status(401).json({ error: 'Phiên đăng nhập không còn hiệu lực.' });
      }
      request.auth = {
        id: user.id,
        role: ROLE_NAMES[user.role],
        username: user.username
      };
      request.authUser = user;
      return next();
    } catch (error) {
      if (error instanceof jwt.JsonWebTokenError || error instanceof jwt.TokenExpiredError) {
        return response.status(401).json({ error: 'Phiên đăng nhập không hợp lệ hoặc đã hết hạn.' });
      }
      return next(error);
    }
  }

  function requireRole(...roles) {
    return (request, response, next) => {
      if (!request.auth || !roles.includes(request.auth.role)) {
        return response.status(403).json({ error: 'Bạn không có quyền thực hiện thao tác này.' });
      }
      return next();
    };
  }

  return { authenticate, requireRole };
}

module.exports = { createAuthMiddleware, ROLE_NAMES };
