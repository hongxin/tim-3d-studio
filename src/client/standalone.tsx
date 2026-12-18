/**
 * Development-only standalone mount. It renders the exact StudioView component
 * and uses the real /tim3d/* protocol served by tools/studio-server.mjs, for
 * visual QA outside an authenticated DSH browser session.
 */

import React from 'react';
import { createRoot } from 'react-dom/client';
import StudioView from './StudioView.js';
import { en, zh } from './locales.js';

const params = new URLSearchParams(window.location.search);
const language = params.get('lang') === 'zh' ? 'zh' : 'en';
const theme = params.get('theme') === 'dark' ? 'dark' : 'light';
const sessionId = params.get('session') || 'qa';

document.documentElement.dataset.theme = theme;
document.documentElement.lang = language === 'zh' ? 'zh-CN' : 'en';
document.title = 'Tim 3D Studio — QA harness';

const dictionary = language === 'zh' ? zh : en;
const t = (key: string, values?: Record<string, string | number>): string => {
  let text = dictionary[key] ?? en[key] ?? key;
  if (values) {
    for (const [name, value] of Object.entries(values)) text = text.replaceAll(`{${name}}`, String(value));
  }
  return text;
};

const container = document.getElementById('root');
if (!container) throw new Error('QA root element is missing');
createRoot(container).render(<StudioView sessionId={sessionId} t={t} />);
