import { chromium } from 'playwright';
import fs from 'fs';
import path from 'path';

async function runTests() {
  console.log('--- STARTING PLAYWRIGHT TESTS FOR UNDO SEND & DELAY SETTINGS ---');
  const browser = await chromium.launch({ headless: true });
  const context = await browser.newContext();
  const page = await context.newPage();

  // Create mock Google Messages page structure
  const html = `
    <!DOCTYPE html>
    <html>
      <head>
        <title>Google Messages Mock</title>
      </head>
      <body>
        <div class="header" data-e2e-conversation-header="true">
          <div class="title-container" data-e2e-header-title="true">
            <h2>John Doe</h2>
          </div>
        </div>
        <mws-message-compose>
          <mws-autosize-textarea>
            <textarea class="hidden-ta" style="display:none;"></textarea>
            <div
              contenteditable="true"
              data-e2e-message-input-box="true"
              role="textbox"
              aria-label="Type an SMS message"
              class="input editable"
              style="min-height: 40px; border: 1px solid #ccc; padding: 8px;"
            ></div>
          </mws-autosize-textarea>
          <mws-message-send-button>
            <button
              class="send-button"
              data-e2e-send-text-button="true"
              aria-label="Send SMS"
              style="width: 40px; height: 40px;"
            >
              Send
            </button>
          </mws-message-send-button>
        </mws-message-compose>
        <div id="dispatched-log" style="margin-top: 20px;"></div>
      </body>
    </html>
  `;

  // Mock https://messages.google.com route so origin and URLs match real Google Messages
  await page.route('https://messages.google.com/**', route => {
    route.fulfill({
      status: 200,
      contentType: 'text/html',
      body: html
    });
  });

  await page.goto('https://messages.google.com/web/conversations/conv_123');

  // Set mock logger
  await page.evaluate(() => {
    // Add logger when send button is clicked
    const sendBtn = document.querySelector('button.send-button');
    const editable = document.querySelector('div.editable');
    const logContainer = document.getElementById('dispatched-log');

    (window).dispatchedMessages = [];

    sendBtn.addEventListener('click', () => {
      const text = (editable.textContent || '').trim();
      if (text) {
        (window).dispatchedMessages.push(text);
        const p = document.createElement('p');
        p.textContent = text;
        logContainer.appendChild(p);
        // Clear composer after sending
        editable.textContent = '';
      }
    });
  });

  // Load dist/content.js
  const contentJs = fs.readFileSync(path.resolve('dist/content.js'), 'utf8');
  await page.addScriptTag({ content: contentJs });

  // Wait for React to mount
  await page.waitForTimeout(600);

  console.log('Checking if messages-plus-root mounted...');
  const rootFound = await page.evaluate(() => !!document.getElementById('messages-plus-root'));
  console.log('Root mounted:', rootFound);
  if (!rootFound) {
    throw new Error('messages-plus-root not found');
  }

  // TEST 1: Rapid multiple messages send
  console.log('\n--- TEST 1: Rapid multiple messages send ---');
  await page.evaluate(() => {
    const editable = document.querySelector('div.editable');
    editable.focus();

    function typeAndEnter(text) {
      editable.textContent = text;
      editable.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertText', data: text }));
      const enterEv = new KeyboardEvent('keydown', {
        key: 'Enter',
        code: 'Enter',
        keyCode: 13,
        which: 13,
        bubbles: true,
        cancelable: true
      });
      window.dispatchEvent(enterEv);
    }

    typeAndEnter('Message 1');
    typeAndEnter('Message 2');
    typeAndEnter('Message 3');
  });

  // Verify banner text shows multiple messages
  await page.waitForTimeout(300);
  const bannerText = await page.evaluate(() => {
    const host = document.getElementById('messages-plus-root');
    const banner = host?.shadowRoot?.querySelector('[data-testid="undo-send-banner"]');
    return banner ? banner.textContent : null;
  });
  console.log('Banner text with 3 queued messages:', bannerText);

  if (!bannerText || !bannerText.includes('Sending 3 messages')) {
    throw new Error(`Expected banner to show "Sending 3 messages", got: "${bannerText}"`);
  }

  // Click "Send all now" button to immediately dispatch all 3
  console.log('Clicking "Send all now"...');
  await page.evaluate(() => {
    const host = document.getElementById('messages-plus-root');
    const sendNowBtn = host?.shadowRoot?.querySelector('[data-testid="undo-send-now-btn"]');
    if (sendNowBtn) sendNowBtn.click();
  });

  // Wait for sequential dispatches to complete (each message has ~300ms + 150ms pause)
  await page.waitForTimeout(2000);

  const dispatched = await page.evaluate(() => (window).dispatchedMessages);
  console.log('Dispatched messages array:', dispatched);

  if (dispatched.length !== 3) {
    throw new Error(`Expected 3 dispatched messages, but got ${dispatched.length}: ${JSON.stringify(dispatched)}`);
  }
  if (dispatched[0] !== 'Message 1' || dispatched[1] !== 'Message 2' || dispatched[2] !== 'Message 3') {
    throw new Error(`Messages were dispatched in wrong order or content: ${JSON.stringify(dispatched)}`);
  }
  console.log('✓ TEST 1 PASSED: All 3 messages were preserved and sent in exact order!');

  // TEST 2: Undo latest message
  console.log('\n--- TEST 2: Undo latest message ---');
  await page.evaluate(() => {
    (window).dispatchedMessages = [];
    const editable = document.querySelector('div.editable');
    editable.focus();

    function typeAndEnter(text) {
      editable.textContent = text;
      editable.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertText', data: text }));
      const enterEv = new KeyboardEvent('keydown', {
        key: 'Enter',
        code: 'Enter',
        keyCode: 13,
        which: 13,
        bubbles: true,
        cancelable: true
      });
      window.dispatchEvent(enterEv);
    }

    typeAndEnter('Keep this message');
    typeAndEnter('Accidental second message');
  });

  await page.waitForTimeout(300);

  // Click "Undo" button
  console.log('Clicking "Undo"...');
  await page.evaluate(() => {
    const host = document.getElementById('messages-plus-root');
    const undoBtn = host?.shadowRoot?.querySelector('[data-testid="undo-send-cancel-btn"]');
    if (undoBtn) undoBtn.click();
  });

  await page.waitForTimeout(300);

  // Composer should now contain the undone message
  const composerContent = await page.evaluate(() => {
    const editable = document.querySelector('div.editable');
    return editable ? editable.textContent : '';
  });
  console.log('Composer content after Undo:', composerContent);
  if (!composerContent.includes('Accidental second message')) {
    throw new Error(`Expected composer to contain "Accidental second message", got: "${composerContent}"`);
  }

  // Banner should now show 1 message remaining
  const bannerAfterUndo = await page.evaluate(() => {
    const host = document.getElementById('messages-plus-root');
    const banner = host?.shadowRoot?.querySelector('[data-testid="undo-send-banner"]');
    return banner ? banner.textContent : null;
  });
  console.log('Banner text after undoing 1 message:', bannerAfterUndo);
  if (!bannerAfterUndo || bannerAfterUndo.includes('Sending 2 messages') || !bannerAfterUndo.includes('Sending to John Doe')) {
    throw new Error(`Expected banner to show 1 message ("Sending to John Doe..."), got: "${bannerAfterUndo}"`);
  }

  // Dispatch the remaining message
  await page.evaluate(() => {
    const host = document.getElementById('messages-plus-root');
    const sendNowBtn = host?.shadowRoot?.querySelector('[data-testid="undo-send-now-btn"]');
    if (sendNowBtn) sendNowBtn.click();
  });
  await page.waitForTimeout(1000);

  const dispatchedTest2 = await page.evaluate(() => (window).dispatchedMessages);
  console.log('Dispatched in Test 2:', dispatchedTest2);
  if (dispatchedTest2.length !== 1 || dispatchedTest2[0] !== 'Keep this message') {
    throw new Error(`Expected only "Keep this message" to be sent, got: ${JSON.stringify(dispatchedTest2)}`);
  }
  console.log('✓ TEST 2 PASSED: Undo popped the latest message and restored it to the composer, keeping earlier message!');

  // TEST 3: Settings delay time configuration
  console.log('\n--- TEST 3: Settings delay time configuration ---');
  // Open full settings
  await page.evaluate(() => {
    window.history.pushState(null, '', '/web/settings/messages-plus');
    window.dispatchEvent(new PopStateEvent('popstate'));
  });

  await page.waitForTimeout(500);

  // Check if FullSettingsPage rendered
  const settingsRendered = await page.evaluate(() => {
    const host = document.getElementById('messages-plus-root');
    const text = host?.shadowRoot?.textContent || '';
    return text.includes('Default Delay Time');
  });
  console.log('Default Delay Time section rendered in settings:', settingsRendered);
  if (!settingsRendered) {
    throw new Error('Default Delay Time section not found in settings');
  }

  // Click 5s button
  console.log('Selecting 5s preset button...');
  await page.evaluate(() => {
    const host = document.getElementById('messages-plus-root');
    const buttons = Array.from(host?.shadowRoot?.querySelectorAll('button') || []);
    const btn5s = buttons.find(b => b.textContent?.trim() === '5s');
    if (btn5s) btn5s.click();
  });

  await page.waitForTimeout(300);

  // Close settings and navigate back to conversations
  await page.evaluate(() => {
    window.history.pushState(null, '', '/web/conversations/conv_123');
    window.dispatchEvent(new PopStateEvent('popstate'));
  });
  await page.waitForTimeout(500);

  // Type a message and check countdown starts at 5
  await page.evaluate(() => {
    const editable = document.querySelector('div.editable');
    editable.focus();
    editable.textContent = 'Testing 5s countdown';
    editable.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertText', data: 'Testing 5s countdown' }));
    const enterEv = new KeyboardEvent('keydown', {
      key: 'Enter',
      code: 'Enter',
      keyCode: 13,
      which: 13,
      bubbles: true,
      cancelable: true
    });
    window.dispatchEvent(enterEv);
  });

  await page.waitForTimeout(200);

  const countdownVal = await page.evaluate(() => {
    const host = document.getElementById('messages-plus-root');
    const countdownEl = host?.shadowRoot?.querySelector('[data-testid="undo-send-countdown"]');
    return countdownEl ? countdownEl.textContent?.trim() : null;
  });
  console.log('Countdown value after changing delay to 5s:', countdownVal);

  if (countdownVal !== '5') {
    throw new Error(`Expected countdown to start at "5", but got "${countdownVal}"`);
  }
  console.log('✓ TEST 3 PASSED: Default delay setting saved and applied to countdown!');

  // TEST 4: Undo all button
  console.log('\n--- TEST 4: Undo all button ---');
  await page.evaluate(() => {
    (window).dispatchedMessages = [];
    const editable = document.querySelector('div.editable');
    editable.focus();

    function typeAndEnter(text) {
      editable.textContent = text;
      editable.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertText', data: text }));
      const enterEv = new KeyboardEvent('keydown', {
        key: 'Enter',
        code: 'Enter',
        keyCode: 13,
        which: 13,
        bubbles: true,
        cancelable: true
      });
      window.dispatchEvent(enterEv);
    }

    typeAndEnter('Line 1');
    typeAndEnter('Line 2');
    typeAndEnter('Line 3');
  });

  await page.waitForTimeout(300);

  // Click "Undo all"
  console.log('Clicking "Undo all"...');
  await page.evaluate(() => {
    const host = document.getElementById('messages-plus-root');
    const undoAllBtn = host?.shadowRoot?.querySelector('[data-testid="undo-send-cancel-all-btn"]');
    if (undoAllBtn) undoAllBtn.click();
  });

  await page.waitForTimeout(300);

  const restoredAll = await page.evaluate(() => {
    const editable = document.querySelector('div.editable');
    return editable ? editable.textContent : '';
  });
  console.log('Restored content after Undo all:\n', restoredAll);
  if (!restoredAll.includes('Line 1') || !restoredAll.includes('Line 2') || !restoredAll.includes('Line 3')) {
    throw new Error(`Expected all 3 lines to be restored into composer, got: "${restoredAll}"`);
  }

  const bannerAfterUndoAll = await page.evaluate(() => {
    const host = document.getElementById('messages-plus-root');
    return host?.shadowRoot?.querySelector('[data-testid="undo-send-banner"]');
  });
  if (bannerAfterUndoAll !== null) {
    throw new Error('Expected banner to be gone after Undo all, but it is still rendered');
  }
  console.log('✓ TEST 4 PASSED: Undo all cancelled the entire queue and restored all messages into composer!');

  // TEST 5: Automatic dispatch when delay timer naturally reaches 0
  console.log('\n--- TEST 5: Automatic dispatch when countdown timer reaches 0 ---');
  // First change delay to 2s
  await page.evaluate(() => {
    const host = document.getElementById('messages-plus-root');
    // Open full settings
    window.history.pushState(null, '', '/web/settings/messages-plus');
    window.dispatchEvent(new PopStateEvent('popstate'));
  });
  await page.waitForTimeout(400);

  await page.evaluate(() => {
    const host = document.getElementById('messages-plus-root');
    const buttons = Array.from(host?.shadowRoot?.querySelectorAll('button') || []);
    const btn2s = buttons.find(b => b.textContent?.trim() === '2s');
    if (btn2s) btn2s.click();
  });
  await page.waitForTimeout(200);

  await page.evaluate(() => {
    window.history.pushState(null, '', '/web/conversations/conv_123');
    window.dispatchEvent(new PopStateEvent('popstate'));
  });
  await page.waitForTimeout(300);

  // Clear composer & logger
  await page.evaluate(() => {
    (window).dispatchedMessages = [];
    const editable = document.querySelector('div.editable');
    editable.focus();

    function typeAndEnter(text) {
      editable.textContent = text;
      editable.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertText', data: text }));
      const enterEv = new KeyboardEvent('keydown', {
        key: 'Enter',
        code: 'Enter',
        keyCode: 13,
        which: 13,
        bubbles: true,
        cancelable: true
      });
      window.dispatchEvent(enterEv);
    }

    typeAndEnter('Auto Send 1');
    typeAndEnter('Auto Send 2');
  });

  console.log('Queued 2 messages with 2s delay. Waiting 3.5s for automatic timeout dispatch...');
  await page.waitForTimeout(3500);

  const autoDispatched = await page.evaluate(() => (window).dispatchedMessages);
  console.log('Auto dispatched messages:', autoDispatched);
  if (autoDispatched.length !== 2 || autoDispatched[0] !== 'Auto Send 1' || autoDispatched[1] !== 'Auto Send 2') {
    throw new Error(`Expected both messages to be auto-dispatched in order, got: ${JSON.stringify(autoDispatched)}`);
  }
  console.log('✓ TEST 5 PASSED: Automatic sequential dispatch worked flawlessly when countdown finished!');

  await browser.close();
  console.log('\n========================================');
  console.log('ALL TESTS PASSED SUCCESSFULLY! 🚀');
  console.log('========================================');
}

runTests().catch(err => {
  console.error('TEST FAILED:', err);
  process.exit(1);
});
