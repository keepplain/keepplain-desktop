// The screens of the window, one line each, in the order of the sidebar. Each file registers itself (shell.js,
// registerScreen) when it is imported; a screen imported by another one registers before it, so only screens
// without a sidebar button (the confirmation) should be imported by others.
import './welcome.js';
import './home.js';
import './memory.js';
import './rules.js';
import './sessions.js';
import './tasks.js';
import './search.js';
import './stats.js';
import './session.js';
import './confirm.js';
import './blame.js';
import './limits.js';
import './storage.js';
import './settings.js';
