import { defineApp } from '../_app.js';
import css from './app.css';
import html from './app.html';
import { run } from './run.js';

defineApp('nebula-ball', { css, html, run, three: true, fonts: ["https://fonts.googleapis.com/css2?family=Caveat:wght@500;700&family=Orbitron:wght@600;800&family=IBM+Plex+Mono:wght@400;500&display=swap"] });
