const express = require('express');

function createChatRouter({ replyToChat }) {
  const router = express.Router();

  router.post('/', async (request, response, next) => {
    try {
      response.json(await replyToChat(request.body));
    } catch (error) {
      next(error);
    }
  });

  return router;
}

module.exports = { createChatRouter };
