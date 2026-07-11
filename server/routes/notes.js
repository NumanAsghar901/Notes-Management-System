const express = require('express');
const mongoose = require('mongoose');
const Note = require('../models/Note');
const requireAuth = require('../middleware/auth');

const router = express.Router();
router.use(requireAuth);

function isValidId(id) {
  return mongoose.Types.ObjectId.isValid(id);
}

// GET /api/notes?search=term  — list the current user's notes, newest first, pinned first
router.get('/', async (req, res) => {
  try {
    const { search } = req.query;
    const query = { owner: req.userId };

    if (search && search.trim()) {
      query.$text = { $search: search.trim() };
    }

    const notes = await Note.find(query).sort({ pinned: -1, updatedAt: -1 });
    res.json({ notes });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Could not load notes.' });
  }
});

// POST /api/notes — create a note
router.post('/', async (req, res) => {
  try {
    const { title, content, tags, pinned } = req.body;
    if (!title || !title.trim()) {
      return res.status(400).json({ error: 'A note needs a title.' });
    }

    const note = await Note.create({
      title: title.trim(),
      content: content || '',
      tags: Array.isArray(tags) ? tags.filter(Boolean).slice(0, 10) : [],
      pinned: Boolean(pinned),
      owner: req.userId,
    });
    res.status(201).json({ note });
  } catch (err) {
    if (err.name === 'ValidationError') {
      return res.status(400).json({ error: Object.values(err.errors)[0].message });
    }
    console.error(err);
    res.status(500).json({ error: 'Could not create the note.' });
  }
});

// PUT /api/notes/:id — update a note (only if it belongs to the requester)
router.put('/:id', async (req, res) => {
  try {
    const { id } = req.params;
    if (!isValidId(id)) return res.status(400).json({ error: 'Invalid note id.' });

    const { title, content, tags, pinned } = req.body;
    const update = {};
    if (title !== undefined) {
      if (!title.trim()) return res.status(400).json({ error: 'A note needs a title.' });
      update.title = title.trim();
    }
    if (content !== undefined) update.content = content;
    if (tags !== undefined) update.tags = Array.isArray(tags) ? tags.filter(Boolean).slice(0, 10) : [];
    if (pinned !== undefined) update.pinned = Boolean(pinned);

    const note = await Note.findOneAndUpdate(
      { _id: id, owner: req.userId },
      update,
      { new: true, runValidators: true }
    );

    if (!note) return res.status(404).json({ error: 'Note not found.' });
    res.json({ note });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Could not update the note.' });
  }
});

// DELETE /api/notes/:id
router.delete('/:id', async (req, res) => {
  try {
    const { id } = req.params;
    if (!isValidId(id)) return res.status(400).json({ error: 'Invalid note id.' });

    const note = await Note.findOneAndDelete({ _id: id, owner: req.userId });
    if (!note) return res.status(404).json({ error: 'Note not found.' });
    res.json({ success: true });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Could not delete the note.' });
  }
});

module.exports = router;
