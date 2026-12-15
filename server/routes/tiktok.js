// TikTok-Slides: Entwurf mit Cover und Funden, Promi-Pool samt Personen,
// fertige Posts und Nachträge. Die Logik steckt in server/tiktok/service.js;
// hier stehen nur Pfade und die Prüfung der ids.

import express from 'express';
import { send, badRequest } from './respond.js';

const ID = /^[a-f0-9]{16}$/;

export function tiktokRouter({ service }) {
  const r = express.Router();
  const id = (req) => {
    if (!ID.test(String(req.params.id ?? ''))) throw badRequest('Ungültige id.');
    return req.params.id;
  };

  r.get('/tiktok', send(() => service.overview()));

  r.post('/tiktok/draft', send(() => service.createDraft()));
  r.put('/tiktok/draft', send((req) => service.saveSlides(req.body?.slides)));
  r.delete('/tiktok/draft', send(() => service.discardDraft()));
  r.post('/tiktok/draft/reroll', send((req) => service.reroll(req.body?.what)));
  r.post('/tiktok/draft/finish', send(() => service.finish()));

  r.post('/tiktok/images', send((req) => service.saveImage(req.body?.data)));
  r.post('/tiktok/link', send((req) => service.linkCard(req.body?.text)));

  r.post('/tiktok/posts/import', send((req) => service.importPost(req.body ?? {})));
  r.delete('/tiktok/posts/:id', send((req) => service.deletePost(id(req))));

  r.post('/tiktok/persons', send((req) => service.addPerson(req.body?.name)));
  r.patch('/tiktok/persons/:id', send((req) => service.updatePerson(id(req), req.body ?? {})));
  r.delete('/tiktok/persons/:id', send((req) => service.removePerson(id(req))));

  r.post('/tiktok/promis', send((req) => service.addPromi(req.body ?? {})));
  r.post('/tiktok/promis/:id/retry', send((req) => service.retryPromi(id(req))));
  r.delete('/tiktok/promis/:id', send((req) => service.removePromi(id(req))));

  return r;
}
