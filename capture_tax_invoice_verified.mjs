import { spawn } from 'child_process';
import fs from 'fs';
import path from 'path';

const CHROME_PATH = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const ARTIFACT_DIR = 'C:\\Users\\tanis\\.gemini\\antigravity\\brain\\c72c07c8-f5c9-4914-ba35-f186c78c346f';

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

async function main() {
  console.log('--- Capturing Tax Invoice Print View ---');
  const userDataDir = path.join(process.cwd(), '.chrome-tax-shot-' + Date.now());
  const chromeProc = spawn(
    CHROME_PATH,
    [
      '--headless=new',
      '--remote-debugging-port=9251',
      `--user-data-dir=${userDataDir}`,
      '--no-first-run',
      '--no-default-browser-check',
      '--window-size=1400,1800',
    ],
    { stdio: 'ignore' }
  );

  await sleep(2500);

  const targetsRes = await fetch('http://127.0.0.1:9251/json');
  const targets = await targetsRes.json();
  const pageTarget = targets.find((t) => t.type === 'page') || targets[0];

  const ws = new WebSocket(pageTarget.webSocketDebuggerUrl);
  let id = 1;
  const pending = new Map();

  ws.onmessage = (event) => {
    const msg = JSON.parse(event.data);
    if (msg.id && pending.has(msg.id)) {
      const { resolve, reject } = pending.get(msg.id);
      pending.delete(msg.id);
      if (msg.error) reject(msg.error);
      else resolve(msg.result);
    }
  };

  await new Promise((r) => (ws.onopen = r));

  function send(method, params = {}) {
    return new Promise((resolve, reject) => {
      const curId = id++;
      pending.set(curId, { resolve, reject });
      ws.send(JSON.stringify({ id: curId, method, params }));
    });
  }

  await send('Page.enable');
  await send('Runtime.enable');

  // 1. Navigate to login
  console.log('Navigating to login...');
  await send('Page.navigate', { url: 'http://localhost:3000/login' });
  await sleep(2500);

  // 2. Perform Admin Login
  console.log('Submitting credentials...');
  await send('Runtime.evaluate', {
    expression: `(() => {
      const inputs = document.querySelectorAll('input');
      const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
      setter.call(inputs[0], 'admin@login');
      inputs[0].dispatchEvent(new Event('input', { bubbles: true }));
      inputs[0].dispatchEvent(new Event('change', { bubbles: true }));
      setter.call(inputs[1], 'admin@123');
      inputs[1].dispatchEvent(new Event('input', { bubbles: true }));
      inputs[1].dispatchEvent(new Event('change', { bubbles: true }));
      const form = document.querySelector('form');
      if (form) form.requestSubmit();
    })()`,
  });

  await sleep(4000);

  // 3. Navigate to Invoices & Billing
  console.log('Navigating to Invoices & Billing...');
  await send('Runtime.evaluate', {
    expression: `(() => {
      const btns = Array.from(document.querySelectorAll('aside button'));
      const invBtn = btns.find(b => b.innerText.includes('Invoices & Billing'));
      if (invBtn) invBtn.click();
    })()`,
  });

  // 4. Wait for search input in Invoices page
  console.log('Waiting for Invoices page search input...');
  for (let i = 0; i < 20; i++) {
    await sleep(1000);
    const searchFound = await send('Runtime.evaluate', {
      expression: `Boolean(document.querySelector('input[placeholder*="Search Invoice" i]'))`,
      returnByValue: true
    });
    if (searchFound.result.value) {
      console.log('Found search input on Invoices page.');
      break;
    }
  }

  // 5. Focus search input and type 237 via CDP
  console.log('Focusing search input and entering 237...');
  await send('Runtime.evaluate', {
    expression: `(() => {
      const input = document.querySelector('input[placeholder*="Search Invoice" i]');
      if (input) input.focus();
    })()`
  });
  await send('Input.insertText', { text: '237' });

  // Wait for loading to finish and row to appear
  console.log('Waiting for search results to load...');
  for (let i = 0; i < 20; i++) {
    await sleep(1000);
    const ready = await send('Runtime.evaluate', {
      expression: `(() => {
        const rows = Array.from(document.querySelectorAll('table tbody tr'));
        if (rows.length === 0) return false;
        if (rows[0].innerText.includes('Loading')) return false;
        return rows.some(r => r.innerText.includes('237'));
      })()`,
      returnByValue: true
    });
    if (ready.result.value) {
      console.log('Found row with 237 after search!');
      break;
    }
  }

  // 6. Find the Tax Invoice MSK/237/NOV/26 row and click the Print button
  console.log('Looking for Tax Invoice row...');
  const clickPrintRes = await send('Runtime.evaluate', {
    expression: `(() => {
      const rows = Array.from(document.querySelectorAll('table tbody tr'));
      const row = rows.find(r => r.innerText.includes('237') || r.innerText.includes('TEAM GLOBAL'));
      if (!row) {
        return 'Tax invoice row not found. Rows count: ' + rows.length + ' Content: ' + rows.map(r => r.innerText.slice(0, 30)).join(' | ');
      }
      const printBtn = row.querySelector('button[title*="Print"]');
      if (printBtn) {
        printBtn.click();
        return 'Clicked print button via title on: ' + row.innerText.slice(0, 40);
      }
      const buttons = row.querySelectorAll('button');
      if (buttons.length >= 2) {
        buttons[1].click();
        return 'Clicked second action button (print)';
      }
      return 'Print button not found in row';
    })()`,
    returnByValue: true
  });
  console.log('Click Print Result:', clickPrintRes.result.value);

  // 7. Wait for print modal to open and fetch full invoice items
  console.log('Waiting for InvoicePrintView modal to open and hydrate...');
  await sleep(5000);

  // 8. Capture screenshot
  const shot = await send('Page.captureScreenshot', { format: 'png' });
  const outPath = path.join(ARTIFACT_DIR, 'tax_invoice_preview_verified.png');
  fs.writeFileSync(outPath, Buffer.from(shot.data, 'base64'));
  console.log(`Screenshot saved to ${outPath}`);

  ws.close();
  chromeProc.kill();
  try {
    fs.rmSync(userDataDir, { recursive: true, force: true });
  } catch {}
  console.log('Completed successfully!');
}

main().catch(err => {
  console.error('Execution error:', err);
  process.exit(1);
});
