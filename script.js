(function () {
      'use strict';

      const QUIET_ZONE_MODULES = 4; // Required white border for reliable jsQR decoding
      const DEFAULT_MESSAGE = 'HELLO! QR codes recover data.';
      const EC_META = [
        { level: 'L', pct: 7,  label: 'Approximately 7% recovery capacity' },
        { level: 'M', pct: 15, label: 'Approximately 15% recovery capacity' },
        { level: 'Q', pct: 25, label: 'Approximately 25% recovery capacity' },
        { level: 'H', pct: 30, label: 'Approximately 30% recovery capacity' }
      ];

      const ANATOMY_INFO = {
        modules: {
          title: 'Black & white modules',
          body: 'Each square represents a single bit: dark or light. Grouped together in bytes (and codewords), they encode the characters of the message.'
        },
        finder: {
          title: 'Three large corner finder patterns',
          body: 'These bullseye squares tell the scanner where the QR code is, its size, and which way is up—even if the code is tilted or upside down.'
        },
        timing: {
          title: 'Timing & alignment patterns',
          body: 'Alternating black-and-white lines and the small corner alignment square help the scanner measure exact row and column spacing on curved or angled surfaces.'
        },
        ec: {
          title: 'Error correction / redundancy area',
          body: 'Alongside the message bits, extra Reed-Solomon backup codewords are interleaved across the grid so a localized scratch does not erase an entire piece of data.'
        }
      };

      const state = {
        level: 'M',
        message: DEFAULT_MESSAGE,
        brushSize: 18,
        activePart: 'modules',
        isDrawing: false,
        lastX: null,
        lastY: null,
        moduleCount: 0,
        // Keep an intact baseline ImageData to accurately measure scratched area
        baselineData: null,
        decodeTimer: null
      };

      const introCanvas = document.getElementById('introCanvas');
      const anatomyCanvas = document.getElementById('anatomyCanvas');
      const qrCanvas = document.getElementById('qrCanvas');
      const qrCtx = qrCanvas.getContext('2d', { willReadFrequently: true });

      const brushSizeInput = document.getElementById('brushSize');
      const brushSizeVal = document.getElementById('brushSizeVal');
      const resetBtn = document.getElementById('resetBtn');
      const messageInput = document.getElementById('messageInput');
      const updateMsgBtn = document.getElementById('updateMsgBtn');

      const statusBadge = document.getElementById('statusBadge');
      const statusText = document.getElementById('statusText');
      const decodedOutput = document.getElementById('decodedOutput');
      const scratchPercentEl = document.getElementById('scratchPercent');
      const matrixInfoEl = document.getElementById('matrixInfo');
      const ecTableBody = document.getElementById('ecTableBody');
      const partExplain = document.getElementById('partExplain');

      function createQR(text, level) {
        // Type number 0 lets qrcode-generator pick the smallest version that fits
        const qr = qrcode(0, level);
        qr.addData(text || ' ');
        qr.make();
        return qr;
      }

      function renderQRToCanvas(canvas, text, level) {
        const ctx = canvas.getContext('2d', { willReadFrequently: true });
        const size = canvas.width;
        const qr = createQR(text, level);
        const count = qr.getModuleCount();
        const totalModules = count + QUIET_ZONE_MODULES * 2;
        const cellSize = size / totalModules;

        // Crisp white background including quiet zone
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, size, size);

        ctx.fillStyle = '#1c1c1a';
        for (let r = 0; r < count; r++) {
          for (let c = 0; c < count; c++) {
            if (qr.isDark(r, c)) {
              const x = Math.floor((c + QUIET_ZONE_MODULES) * cellSize);
              const y = Math.floor((r + QUIET_ZONE_MODULES) * cellSize);
              const w = Math.ceil((c + QUIET_ZONE_MODULES + 1) * cellSize) - x;
              const h = Math.ceil((r + QUIET_ZONE_MODULES + 1) * cellSize) - y;
              ctx.fillRect(x, y, w, h);
            }
          }
        }
        return { qr, count, cellSize };
      }

      function drawAnatomyDiagram() {
        const ctx = anatomyCanvas.getContext('2d');
        const size = anatomyCanvas.width;
        const qr = createQR('QR ANATOMY', 'M');
        const count = qr.getModuleCount();
        const total = count + 4; // 2-module quiet zone for clean diagram framing
        const cell = size / total;
        const offset = 2;

        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, size, size);

        for (let r = 0; r < count; r++) {
          for (let c = 0; c < count; c++) {
            const isDark = qr.isDark(r, c);
            const inFinder =
              (r < 7 && c < 7) ||
              (r < 7 && c >= count - 7) ||
              (r >= count - 7 && c < 7);
            const inTiming = r === 6 || c === 6;
            const inAlignment =
              count >= 25 &&
              r >= count - 9 && r <= count - 5 &&
              c >= count - 9 && c <= count - 5;
            const inEC = !inFinder && !inTiming && !inAlignment && (r + c > count + 6);

            let color = isDark ? '#1c1c1a' : '#f2f2ec';

            if (state.activePart === 'finder') {
              if (inFinder) {
                color = isDark ? '#2457a7' : '#dbe6f7';
              } else {
                color = isDark ? '#c9c9c2' : '#f8f8f5';
              }
            } else if (state.activePart === 'timing') {
              if (inTiming || inAlignment) {
                color = isDark ? '#2457a7' : '#dbe6f7';
              } else {
                color = isDark ? '#c9c9c2' : '#f8f8f5';
              }
            } else if (state.activePart === 'ec') {
              if (inEC) {
                color = isDark ? '#2457a7' : '#dbe6f7';
              } else {
                color = isDark ? '#c9c9c2' : '#f8f8f5';
              }
            }

            const x = Math.floor((c + offset) * cell);
            const y = Math.floor((r + offset) * cell);
            const w = Math.ceil((c + offset + 1) * cell) - x;
            const h = Math.ceil((r + offset + 1) * cell) - y;
            ctx.fillStyle = color;
            ctx.fillRect(x, y, w, h);
          }
        }
      }

      function setActivePart(part) {
        state.activePart = part;
        document.querySelectorAll('.part-btn').forEach((btn) => {
          btn.classList.toggle('active', btn.dataset.part === part);
        });
        const info = ANATOMY_INFO[part];
        partExplain.innerHTML = '<strong>' + info.title + '</strong>' + info.body;
        drawAnatomyDiagram();
      }

      document.querySelectorAll('.part-btn').forEach((btn) => {
        btn.addEventListener('click', () => setActivePart(btn.dataset.part));
      });

      anatomyCanvas.addEventListener('click', (e) => {
        const rect = anatomyCanvas.getBoundingClientRect();
        const x = (e.clientX - rect.left) / rect.width;
        const y = (e.clientY - rect.top) / rect.height;
        if ((x < 0.36 && y < 0.36) || (x > 0.64 && y < 0.36) || (x < 0.36 && y > 0.64)) {
          setActivePart('finder');
        } else if (Math.abs(x - 0.31) < 0.05 || Math.abs(y - 0.31) < 0.05 || (x > 0.62 && y > 0.62 && x < 0.8 && y < 0.8)) {
          setActivePart('timing');
        } else if (x + y > 1.25) {
          setActivePart('ec');
        } else {
          setActivePart('modules');
        }
      });

      function resetExperimentQR() {
        const { count } = renderQRToCanvas(qrCanvas, state.message, state.level);
        state.moduleCount = count;
        state.baselineData = qrCtx.getImageData(0, 0, qrCanvas.width, qrCanvas.height);
        matrixInfoEl.textContent = count + ' × ' + count + ' modules (Level ' + state.level + ')';
        updateECTable();
        runDecode();
      }

      function computeScratchedAreaPercent() {
        if (!state.baselineData) return 0;
        const current = qrCtx.getImageData(0, 0, qrCanvas.width, qrCanvas.height).data;
        const base = state.baselineData.data;
        let darkBaselinePixels = 0;
        let erasedDarkPixels = 0;

        for (let i = 0; i < base.length; i += 4) {
          const baseIsDark = base[i] < 128;
          if (baseIsDark) {
            darkBaselinePixels++;
            if (current[i] > 200) {
              erasedDarkPixels++;
            }
          }
        }
        if (darkBaselinePixels === 0) return 0;
        return (erasedDarkPixels / darkBaselinePixels) * 100;
      }

      function runDecode() {
        const imgData = qrCtx.getImageData(0, 0, qrCanvas.width, qrCanvas.height);
        let result = null;
        try {
          result = jsQR(imgData.data, imgData.width, imgData.height, {
            inversionAttempts: 'dontInvert'
          });
        } catch (err) {
          result = null;
        }

        const scratchedPct = computeScratchedAreaPercent();
        scratchPercentEl.textContent = scratchedPct.toFixed(1) + '%';

        if (result && result.data) {
          statusBadge.className = 'status-badge readable';
          statusText.textContent = 'Readable';
          decodedOutput.className = 'decoded-box';
          decodedOutput.textContent = result.data;
        } else {
          statusBadge.className = 'status-badge unreadable';
          statusText.textContent = 'Unreadable';
          decodedOutput.className = 'decoded-box failed';
          decodedOutput.textContent = 'Could not decode QR code. Try resetting or switching to a higher error correction level.';
        }
      }

      function scheduleDecode() {
        if (state.decodeTimer) clearTimeout(state.decodeTimer);
        state.decodeTimer = setTimeout(runDecode, 35);
      }

      function getCanvasPoint(clientX, clientY) {
        const rect = qrCanvas.getBoundingClientRect();
        return {
          x: ((clientX - rect.left) / rect.width) * qrCanvas.width,
          y: ((clientY - rect.top) / rect.height) * qrCanvas.height
        };
      }

      function scratchLine(x1, y1, x2, y2) {
        qrCtx.save();
        qrCtx.strokeStyle = '#ffffff';
        qrCtx.fillStyle = '#ffffff';
        qrCtx.lineWidth = state.brushSize;
        qrCtx.lineCap = 'round';
        qrCtx.lineJoin = 'round';
        qrCtx.beginPath();
        qrCtx.moveTo(x1, y1);
        qrCtx.lineTo(x2, y2);
        qrCtx.stroke();
        qrCtx.restore();
      }

      qrCanvas.addEventListener('mousedown', (e) => {
        state.isDrawing = true;
        const pt = getCanvasPoint(e.clientX, e.clientY);
        state.lastX = pt.x;
        state.lastY = pt.y;
        scratchLine(pt.x, pt.y, pt.x, pt.y);
        scheduleDecode();
      });

      window.addEventListener('mousemove', (e) => {
        if (!state.isDrawing) return;
        const pt = getCanvasPoint(e.clientX, e.clientY);
        scratchLine(state.lastX, state.lastY, pt.x, pt.y);
        state.lastX = pt.x;
        state.lastY = pt.y;
        scheduleDecode();
      });

      window.addEventListener('mouseup', () => {
        if (state.isDrawing) {
          state.isDrawing = false;
          runDecode();
        }
      });

      qrCanvas.addEventListener('touchstart', (e) => {
        e.preventDefault();
        if (!e.touches.length) return;
        state.isDrawing = true;
        const pt = getCanvasPoint(e.touches[0].clientX, e.touches[0].clientY);
        state.lastX = pt.x;
        state.lastY = pt.y;
        scratchLine(pt.x, pt.y, pt.x, pt.y);
        scheduleDecode();
      }, { passive: false });

      qrCanvas.addEventListener('touchmove', (e) => {
        e.preventDefault();
        if (!state.isDrawing || !e.touches.length) return;
        const pt = getCanvasPoint(e.touches[0].clientX, e.touches[0].clientY);
        scratchLine(state.lastX, state.lastY, pt.x, pt.y);
        state.lastX = pt.x;
        state.lastY = pt.y;
        scheduleDecode();
      }, { passive: false });

      qrCanvas.addEventListener('touchend', () => {
        if (state.isDrawing) {
          state.isDrawing = false;
          runDecode();
        }
      });

      document.querySelectorAll('.btn-level').forEach((btn) => {
        btn.addEventListener('click', () => {
          state.level = btn.dataset.level;
          document.querySelectorAll('.btn-level').forEach((b) => {
            b.classList.toggle('active', b.dataset.level === state.level);
          });
          resetExperimentQR();
        });
      });

      brushSizeInput.addEventListener('input', () => {
        state.brushSize = Number(brushSizeInput.value);
        brushSizeVal.textContent = state.brushSize + 'px';
      });

      resetBtn.addEventListener('click', resetExperimentQR);

      function applyMessage(text) {
        const cleaned = (text || '').trim();
        state.message = cleaned || DEFAULT_MESSAGE;
        messageInput.value = state.message;
        resetExperimentQR();
      }

      updateMsgBtn.addEventListener('click', () => applyMessage(messageInput.value));
      messageInput.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') applyMessage(messageInput.value);
      });

      document.querySelectorAll('.preset-chip').forEach((chip) => {
        chip.addEventListener('click', () => applyMessage(chip.dataset.msg));
      });

      function updateECTable() {
        ecTableBody.innerHTML = '';
        EC_META.forEach((item) => {
          const qr = createQR(state.message, item.level);
          const count = qr.getModuleCount();
          const tr = document.createElement('tr');
          if (item.level === state.level) tr.className = 'active-row';

          tr.innerHTML =
            '<td class="mono"><strong>' + item.level + '</strong></td>' +
            '<td>~' + item.pct + '% codewords</td>' +
            '<td><div class="bar-track"><div class="bar-fill" style="width:' + (item.pct / 30) * 100 + '%"></div></div></td>' +
            '<td class="mono">' + count + '×' + count + ' (' + (count * count) + ' modules)</td>';
          ecTableBody.appendChild(tr);
        });
      }

      function scrollToExperiment() {
        document.getElementById('experiment').scrollIntoView({ behavior: 'smooth', block: 'start' });
      }

      document.getElementById('dmgCornerBtn').addEventListener('click', () => {
        resetExperimentQR();
        const size = qrCanvas.width;
        const cell = size / (state.moduleCount + QUIET_ZONE_MODULES * 2);
        const start = QUIET_ZONE_MODULES * cell;
        const finderSize = 7 * cell;
        qrCtx.fillStyle = '#ffffff';
        qrCtx.fillRect(start - 2, start - 2, finderSize + 4, finderSize + 4);
        runDecode();
        scrollToExperiment();
      });

      document.getElementById('dmgCenterBtn').addEventListener('click', () => {
        resetExperimentQR();
        const cx = qrCanvas.width / 2;
        const cy = qrCanvas.height / 2;
        qrCtx.fillStyle = '#ffffff';
        qrCtx.beginPath();
        qrCtx.arc(cx, cy, qrCanvas.width * 0.13, 0, Math.PI * 2);
        qrCtx.fill();
        runDecode();
        scrollToExperiment();
      });

      document.getElementById('dmgTopBtn').addEventListener('click', () => {
        resetExperimentQR();
        const size = qrCanvas.width;
        const cell = size / (state.moduleCount + QUIET_ZONE_MODULES * 2);
        const y = (QUIET_ZONE_MODULES + 6) * cell;
        qrCtx.fillStyle = '#ffffff';
        qrCtx.fillRect(QUIET_ZONE_MODULES * cell, y - cell, state.moduleCount * cell, cell * 2.6);
        runDecode();
        scrollToExperiment();
      });

      document.getElementById('startExploringBtn').addEventListener('click', () => {
        document.getElementById('how-it-works').scrollIntoView({ behavior: 'smooth' });
      });

      document.getElementById('repeatBtn').addEventListener('click', () => {
        resetExperimentQR();
        scrollToExperiment();
      });

      window.addEventListener('load', () => {
        renderQRToCanvas(introCanvas, 'HELLO! QR codes recover data.', 'M');
        drawAnatomyDiagram();
        resetExperimentQR();
      });
    })();
