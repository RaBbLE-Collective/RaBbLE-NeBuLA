import { defineApp } from '../_app.js';
import css from './app.css';
import html from './app.html';
import data from './data.json.txt';
import { run } from './run.js';

defineApp('nebula-fourier', { css, html, run, three: false, fonts: ["https://fonts.googleapis.com/css2?family=Exo+2:wght@400;600;800;900&family=Share+Tech+Mono&display=swap"], data: { fdata: data } });
