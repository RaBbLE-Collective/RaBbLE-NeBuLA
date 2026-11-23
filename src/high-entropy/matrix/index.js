import { defineApp } from '../_app.js';
import css from './app.css';
import html from './app.html';
import { run } from './run.js';

defineApp('nebula-matrix', { css, html, run, three: false, fonts: ["https://fonts.googleapis.com/css2?family=Instrument+Sans:wght@400;500;600&family=DM+Mono:wght@400;500&display=swap"] });
