import { app } from 'electron';
import { applyDataFolder } from './data-folder.js';

// Imported for this effect, first, by index.ts: imports run in order, so no other module can read the path earlier.
applyDataFolder(app);
