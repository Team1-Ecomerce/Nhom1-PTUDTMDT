const express = require('express');

function createAuthRouter({ authService }) {
  const router = express.Router();

  router.post('/login', async (request, response, next) => {
    try {
      const identifier = request.body?.identifier ?? request.body?.username ?? request.body?.email;
      response.json(await authService.login(identifier, request.body?.password));
    } catch (error) {
      next(error);
    }
  });

  router.post('/register', async (request, response, next) => {
    try {
      response.status(201).json(await authService.register(request.body));
    } catch (error) {
      next(error);
    }
  });

  return router;
}

module.exports = { createAuthRouter };
