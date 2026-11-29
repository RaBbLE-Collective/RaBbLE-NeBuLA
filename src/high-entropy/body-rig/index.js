import { defineApp } from '../_app.js';
import css from './app.css';
import html from './app.html';
import { run } from './run.js';

defineApp('nebula-body-rig', { css, html, run, three: true, fonts: ["https://fonts.googleapis.com/css2?family=Kalam:wght@400;700&family=JetBrains+Mono:wght@400;600&display=swap"] });
