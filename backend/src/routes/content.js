const express = require('express');

function createContentRouter({ siteContentService }) {
  const router = express.Router();
  router.get('/:key', (request, response, next) => {
    try {
      response.json({ content: siteContentService.get(request.params.key) });
    } catch (error) {
      next(error);
    }
  });
  return router;
}

module.exports = { createContentRouter };
