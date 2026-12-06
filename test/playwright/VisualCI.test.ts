/**
 * Copyright (c) 2026 The xterm.js authors. All rights reserved.
 * @license MIT
 */

// Writes a set of scenes to the terminal with the DOM and the WebGL renderer
// and saves a screenshot of each to visualci-out/, for VisualCI to compare.

import test from '@playwright/test';
import { mkdirSync, writeFileSync } from 'fs';
import { dirname, resolve } from 'path';
import { ITestContext, createTestContext, openTerminal } from './TestUtils';

test.use({ launchOptions: { args: ['--enable-unsafe-swiftshader'] } });

const ESC = '\x1b[';
const scenes: { name: string, options?: object, font?: boolean, data: string }[] = [
  {
    name: 'colors-16',
    data: [0, 1, 2, 3, 4, 5, 6, 7].map(i => `${ESC}3${i}mfg${i} ${ESC}9${i}mbright${i}${ESC}0m`).join(' ') + '\r\n' +
      [0, 1, 2, 3, 4, 5, 6, 7].map(i => `${ESC}4${i}m bg${i} ${ESC}10${i}m br${i} ${ESC}0m`).join('')
  },
  {
    name: 'colors-256',
    data: Array.from({ length: 256 }, (_, i) => `${ESC}48;5;${i}m ${(i + 1) % 32 === 0 ? `${ESC}0m\r\n` : ''}`).join('') + `${ESC}0m`
  },
  {
    name: 'colors-truecolor',
    data: Array.from({ length: 6 }, (_, r) => Array.from({ length: 40 }, (_, x) => `${ESC}48;2;${x * 6};${r * 50};${255 - x * 6}m `).join('') + `${ESC}0m\r\n`).join('')
  },
  {
    name: 'attributes',
    data: `${ESC}1mbold${ESC}0m ${ESC}2mdim${ESC}0m ${ESC}3mitalic${ESC}0m ${ESC}7minverse${ESC}0m ${ESC}9mstrike${ESC}0m ${ESC}53moverline${ESC}0m\r\n` +
      `${ESC}4munderline${ESC}0m ${ESC}4:2mdouble${ESC}0m ${ESC}4:3mcurly${ESC}0m ${ESC}4:4mdotted${ESC}0m ${ESC}4:5mdashed${ESC}0m\r\n` +
      `${ESC}4:3m${ESC}58;5;196mred curly${ESC}0m ${ESC}1;3;4mbold italic underline${ESC}0m ${ESC}8mhidden${ESC}0m`
  },
  {
    name: 'box-drawing',
    data: '┌──┬──┐ ╔══╦══╗ ╭──╮ ░▒▓█\r\n│  │  │ ║  ║  ║ │  │ ▀▄▌▐\r\n├──┼──┤ ╠══╬══╣ ╰──╯ ▖▗▘▝\r\n└──┴──┘ ╚══╩══╝ ━┃┏┓┗┛ ⣿⡇\r\n ▁▂▃▄▅▆▇█'
  },
  {
    name: 'wide-characters',
    data: '中文字符 日本語 한국어\r\nwide: 你好 | narrow: hi\r\n😀 🚀 ✨ 👍🏽 🇳🇿'
  },
  {
    name: 'selection',
    data: 'The quick brown fox jumps over\r\nthe lazy dog, again and again.'
  },
  {
    // Glyphs taller than the cell: those on row 3 reach up into row 2
    name: 'tall-glyphs',
    options: { cols: 10, rows: 5, fontFamily: 'Tall', fontSize: 24 },
    font: true,
    data: 'HH\r\n\r\n  HH'
  }
];

for (const renderer of ['dom', 'webgl']) {
  test.describe(`VisualCI screenshots (${renderer})`, () => {
    let ctx: ITestContext;
    test.beforeAll(async ({ browser }) => {
      ctx = await createTestContext(browser);
      await ctx.page.evaluate(`(async () => {
        window.tallFont = new FontFace('Tall', "url(/fonts/kongtext.regular.ttf) format('truetype')", { ascentOverride: '50%', descentOverride: '0%' });
        await window.tallFont.load();
        document.fonts.add(window.tallFont);
      })()`);
    });
    test.afterAll(async () => await ctx.page.close());
    test.skip(({ browserName }) => browserName !== 'chromium');

    for (const scene of scenes) {
      test(scene.name, async () => {
        await openTerminal(ctx, {
          cols: 40, rows: 8, fontSize: 14, cursorBlink: false,
          theme: { background: '#1e1e1e', foreground: '#d4d4d4', selectionBackground: '#264f78' },
          ...scene.options
        });
        if (renderer === 'webgl') {
          await ctx.page.evaluate(`window.term.loadAddon(new window.WebglAddon(true))`);
        }
        await ctx.page.evaluate(`new Promise(r => window.term.write(${JSON.stringify(scene.data)}, r))`);
        if (scene.name === 'selection') {
          await ctx.page.evaluate(`window.term.select(4, 0, 30)`);
        }
        await ctx.page.evaluate(`document.fonts.ready`);
        const screen = ctx.page.locator('#terminal-container .xterm-screen');
        // Capture until two screenshots in a row match, so a frame still being drawn isn't saved
        let previous = await screen.screenshot();
        for (let attempt = 0; attempt < 5; attempt++) {
          await ctx.page.waitForTimeout(100);
          const current = await screen.screenshot();
          if (current.equals(previous)) {
            break;
          }
          previous = current;
        }
        const file = resolve('visualci-out', renderer, `${scene.name}.png`);
        mkdirSync(dirname(file), { recursive: true });
        writeFileSync(file, previous);
      });
    }
  });
}
