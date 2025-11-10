// --- Simulation Data ---

const pageSequence = [7, 0, 1, 2, 0, 3, 0, 4, 2, 3, 0, 3, 2];
const ramSize = 3;
let ramFrames = Array(ramSize).fill(null); // Physical memory
let diskPages = [...new Set(pageSequence)]; // All unique pages
let step = 0;
let fifoQueue = [];
let lruStack = [];
let currentAlgo = 'FIFO';
// Track completion and faults for both algorithms
let algoResults = { FIFO: null, LRU: null };
// --- Metrics Tracking ---
let lastStepTimestamp = null; // timestamp of previous nextStep() call
let interStepIntervals = []; // ms between successive nextStep calls
let peakFramesUsed = 0;
let totalUniquePages = diskPages.length;
let chartInstance = null; // Chart.js instance if created

// --- DOM Elements ---
const virtualPagesDiv = document.getElementById('virtual-pages');
const physicalFramesDiv = document.getElementById('physical-frames');
const diskPagesDiv = document.getElementById('disk-pages');
const nextStepBtn = document.getElementById('next-step');
const statusIndicator = document.getElementById('status-indicator');
const stepIndicator = document.getElementById('step-indicator');
const algoSelect = document.getElementById('algo-select');
const currentAlgoSpan = document.getElementById('current-algo');



// --- Render Functions ---
function renderVirtualMemory() {
    virtualPagesDiv.innerHTML = '';
    pageSequence.forEach((page, idx) => {
        const box = document.createElement('div');
        box.className = 'page-box';
        box.textContent = page;
        if (idx === step) box.style.border = '3px solid #2196f3';
        virtualPagesDiv.appendChild(box);
    });
}

function renderPhysicalMemory(hitIdx = -1, faultIdx = -1) {
    physicalFramesDiv.innerHTML = '';
    ramFrames.forEach((page, idx) => {
        const box = document.createElement('div');
        box.className = 'frame-box';
        box.textContent = page !== null ? page : '-';
        if (idx === hitIdx) box.classList.add('page-hit');
        if (idx === faultIdx) box.classList.add('page-fault');
        physicalFramesDiv.appendChild(box);
    });
}

function renderDisk() {
    diskPagesDiv.innerHTML = '';
    diskPages.forEach(page => {
        if (!ramFrames.includes(page)) {
            const box = document.createElement('div');
            box.className = 'disk-box';
            box.textContent = page;
            diskPagesDiv.appendChild(box);
        }
    });
}

function renderPageTable(currentPage = null, hitIdx = -1, faultIdx = -1) {
    const tableBody = document.querySelector('#page-table tbody');
    tableBody.innerHTML = '';
    // For each unique virtual page, show mapping
    diskPages.forEach((vpage) => {
        let row = document.createElement('tr');
        // Find if this page is in RAM
        let pframe = ramFrames.indexOf(vpage);
        let valid = pframe !== -1 ? 1 : 0;
        let lastUsedOrOrder = '-';
        if (pframe !== -1) {
            if (currentAlgo === 'FIFO') {
                lastUsedOrOrder = fifoQueue.indexOf(pframe) + 1;
            } else if (currentAlgo === 'LRU') {
                lastUsedOrOrder = lruStack.indexOf(pframe) + 1;
            }
        }
        // Highlight row if this is the current page
        if (vpage === currentPage && hitIdx !== -1) row.classList.add('highlight-hit');
        if (vpage === currentPage && faultIdx !== -1) row.classList.add('highlight-fault');

        row.innerHTML = `
            <td>${vpage}</td>
            <td>${pframe !== -1 ? pframe : '-'}</td>
            <td>${valid}</td>
            <td>${lastUsedOrOrder}</td>
        `;
        tableBody.appendChild(row);
    });
}

// --- Status Panel Statistics ---
let pageHits = 0;
let pageFaults = 0;

function updateIndicators(status) {
    stepIndicator.textContent = `Step: ${step + 1} / ${pageSequence.length}`;
    statusIndicator.textContent = status;
    currentAlgoSpan.textContent = `Algorithm: ${currentAlgo}`;
    // Update status panel
    const statTotalSteps = document.getElementById('stat-total-steps');
    const statHits = document.getElementById('stat-hits');
    const statFaults = document.getElementById('stat-faults');
    const statFaultRatio = document.getElementById('stat-fault-ratio');
    const statCurrentStep = document.getElementById('stat-current-step');
    if (statTotalSteps) statTotalSteps.textContent = pageSequence.length;
    if (statHits) statHits.textContent = pageHits;
    if (statFaults) statFaults.textContent = pageFaults;
    if (statFaultRatio) statFaultRatio.textContent = (pageHits + pageFaults > 0) ? (pageFaults / (pageHits + pageFaults)).toFixed(2) : '0.00';
    if (statCurrentStep) statCurrentStep.textContent = step + 1;
    // New indicators (may be absent on older HTML versions)
    const statEfficiency = document.getElementById('stat-efficiency');
    const statAvgTime = document.getElementById('stat-avg-time');
    const statUniquePages = document.getElementById('stat-unique-pages');
    const statPeakFrames = document.getElementById('stat-peak-frames');
    const totalAccesses = pageHits + pageFaults;
    const efficiency = totalAccesses > 0 ? (pageHits / totalAccesses) * 100 : 0;
    if (statEfficiency) statEfficiency.textContent = `${efficiency.toFixed(1)}%`;
    if (statAvgTime) {
        const avgMs = interStepIntervals.length > 0 ? (interStepIntervals.reduce((a,b)=>a+b,0)/interStepIntervals.length) : 0;
        statAvgTime.textContent = `${avgMs.toFixed(1)} ms`;
    }
    if (statUniquePages) statUniquePages.textContent = totalUniquePages;
    if (statPeakFrames) statPeakFrames.textContent = peakFramesUsed;
}

function recordStepMetrics() {
    // Update total unique pages
    totalUniquePages = new Set(pageSequence).size;
    // Update peak frames used
    const usedFrames = ramFrames.filter(p => p !== null).length;
    if (usedFrames > peakFramesUsed) peakFramesUsed = usedFrames;
    // Update indicators (reuse existing function to update DOM)
    updateIndicators('');
}

// --- Address Translation Helper ---
function toHex(n) {
    return '0x' + n.toString(16).toUpperCase();
}

function formatTranslation(page, frame, offset) {
    // page: virtual page number (integer)
    // frame: physical frame index or null if not present
    // offset: integer < 4096
    const pageBase = page * 0x1000;
    const virtualAddr = pageBase + offset;
    let out = `Virtual Address: ${toHex(virtualAddr)} → Page ${page}, Offset ${offset}`;
    if (frame === null || frame === -1) {
        out += ` → Page not in RAM; will be loaded from Disk`;
    } else {
        const physBase = frame * 0x1000;
        const physicalAddr = physBase + offset;
        out += ` → Frame ${frame} → Physical Address: ${toHex(physicalAddr)}`;
    }
    return out;
}

// --- User Input Helpers ---
function parseSequence(input) {
    if (!input || input.trim() === '') {
        throw new Error('Sequence is empty. Please enter a comma-separated list of non-negative integers.');
    }
    const parts = input.split(',').map(s => s.trim()).filter(s => s !== '');
    if (parts.length === 0) throw new Error('Sequence is empty.');
    const seq = parts.map((p, idx) => {
        if (!/^\d+$/.test(p)) {
            throw new Error(`Invalid token at position ${idx + 1}: "${p}". Only non-negative integers allowed.`);
        }
        return Number(p);
    });
    return seq;
}

function initFromUserInput() {
    const errorDiv = document.getElementById('input-error');
    errorDiv.textContent = '';
    try {
        const seqInputEl = document.getElementById('sequence-input');
        const presetSelect = document.getElementById('preset-select');
        const preset = presetSelect ? presetSelect.value : 'custom';
        let seq = [];

        if (preset === 'custom') {
            seq = parseSequence(seqInputEl.value);
        } else if (preset === 'chrome') {
            // A small locality-heavy example
            seq = [1,2,1,3,1,4,1,2,1,5,1,2,1];
            seqInputEl.value = seq.join(',');
        } else if (preset === 'random') {
            // Random sequence (length 15, pages 0..7)
            const len = 15;
            const maxPage = 7;
            seq = Array.from({length: len}, () => Math.floor(Math.random() * (maxPage + 1)));
            seqInputEl.value = seq.join(',');
        } else if (preset === 'worst') {
            // Worst-case for small ramSize: cycle ramSize+1 unique pages
            const unique = ramSize + 1;
            for (let i = 0; i < 12; i++) seq.push(i % unique);
            seqInputEl.value = seq.join(',');
        } else {
            seq = parseSequence(seqInputEl.value);
        }

        // Validate frame size (keep existing ramSize as requested)
        if (!(Number.isInteger(ramSize) && ramSize > 0)) {
            throw new Error('Invalid frame size: current ramSize must be a positive integer.');
        }

        // Apply new sequence to existing pageSequence array (pageSequence is a const array)
        pageSequence.length = 0;
        pageSequence.push(...seq);
        diskPages = [...new Set(pageSequence)];

        // Reinitialize runtime structures
        ramFrames = Array(ramSize).fill(null);
        step = 0;
        fifoQueue = [];
        lruStack = [];
        pageHits = 0;
        pageFaults = 0;

        // Reset and render
        resetSimulation();

        // Disable editing controls while simulation runs
        seqInputEl.disabled = true;
        if (presetSelect) presetSelect.disabled = true;
        document.getElementById('start-sim').disabled = true;
        document.getElementById('enable-edit').disabled = false;

        // Ensure Next Step is enabled so user can step through
        nextStepBtn.disabled = false;
    } catch (err) {
        document.getElementById('input-error').textContent = err.message;
    }
}
function nextStep() {
    // Track inter-call interval (time between successive nextStep invocations)
    const now = Date.now();
    if (lastStepTimestamp !== null) {
        interStepIntervals.push(now - lastStepTimestamp);
    }
    lastStepTimestamp = now;

    if (step >= pageSequence.length) return;
    const requestedPage = pageSequence[step];
    let status = '';
    let hitIdx = -1, faultIdx = -1;

    // Check if page is in RAM
    let frameIdx = ramFrames.indexOf(requestedPage);
    if (frameIdx !== -1) {
        // Page Hit
        status = `Page ${requestedPage} - HIT!`;
        hitIdx = frameIdx;
        pageHits++;
        if (currentAlgo === 'LRU') {
            // Move to top of LRU stack
            lruStack = lruStack.filter(idx => idx !== frameIdx);
            lruStack.push(frameIdx);
        }
        // Show address translation for hit
        try {
            const transDiv = document.getElementById('translation-box');
            const offset = 35; // fixed small offset for consistent display
            if (transDiv) transDiv.textContent = formatTranslation(requestedPage, frameIdx, offset);
        } catch (e) { console.warn('translation update failed', e); }
    } else {
        // Page Fault
        status = `Page ${requestedPage} - FAULT!`;
        pageFaults++;
        // Find empty frame or replace
        let emptyIdx = ramFrames.indexOf(null);
        // Before loading, show translation that page is not in RAM
        try {
            const transDiv = document.getElementById('translation-box');
            const offset = 35;
            if (transDiv) transDiv.textContent = formatTranslation(requestedPage, null, offset);
        } catch (e) { console.warn('translation update failed', e); }
        if (emptyIdx !== -1) {
            ramFrames[emptyIdx] = requestedPage;
            if (currentAlgo === 'FIFO') {
                fifoQueue.push(emptyIdx);
            } else if (currentAlgo === 'LRU') {
                lruStack.push(emptyIdx);
            }
            faultIdx = emptyIdx;
            // After loading, update translation to show new mapping
            try {
                const transDiv = document.getElementById('translation-box');
                const offset = 35;
                if (transDiv) setTimeout(() => { transDiv.textContent = formatTranslation(requestedPage, emptyIdx, offset); }, 220);
            } catch (e) { console.warn('translation update failed', e); }
        } else {
            if (currentAlgo === 'FIFO') {
                // FIFO replacement
                const outIdx = fifoQueue.shift();
                ramFrames[outIdx] = requestedPage;
                fifoQueue.push(outIdx);
                faultIdx = outIdx;
                try {
                    const transDiv = document.getElementById('translation-box');
                    const offset = 35;
                    if (transDiv) setTimeout(() => { transDiv.textContent = formatTranslation(requestedPage, outIdx, offset); }, 220);
                } catch (e) { console.warn('translation update failed', e); }
            } else if (currentAlgo === 'LRU') {
                // LRU replacement
                const outIdx = lruStack.shift();
                ramFrames[outIdx] = requestedPage;
                lruStack.push(outIdx);
                faultIdx = outIdx;
                try {
                    const transDiv = document.getElementById('translation-box');
                    const offset = 35;
                    if (transDiv) setTimeout(() => { transDiv.textContent = formatTranslation(requestedPage, outIdx, offset); }, 220);
                } catch (e) { console.warn('translation update failed', e); }
            }
        }
    }
    renderVirtualMemory();
    renderPhysicalMemory(hitIdx, faultIdx);
    renderDisk();
    renderPageTable(requestedPage, hitIdx, faultIdx);
    updateIndicators(status);
    // record live metrics for this step
    recordStepMetrics();
    step++;
    if (step >= pageSequence.length) {
        nextStepBtn.disabled = true;
        // Store result for this algorithm
        algoResults[currentAlgo] = pageFaults;
        const summaryDiv = document.getElementById('algo-summary');
        // If both are done, show summary. If only one, prompt to run the other.
        if (algoResults.FIFO !== null && algoResults.LRU !== null) {
            showAlgoSummary();
        } else {
            if (summaryDiv) {
                const other = currentAlgo === 'FIFO' ? 'LRU' : 'FIFO';
                summaryDiv.innerHTML = `<b>Now run the simulation with the <span style='color:#2a2a4a;'>${other}</span> algorithm to compare results.</b>`;
            }
        }
    }
}

// --- Algorithm Comparison Summary ---
function showAlgoSummary() {
    // Run both algorithms on the same sequence and count faults
    function simulateAlgo(algo) {
        let frames = Array(ramSize).fill(null);
        let queue = [];
        let stack = [];
        let faults = 0;
        for (let i = 0; i < pageSequence.length; i++) {
            let page = pageSequence[i];
            let idx = frames.indexOf(page);
            if (idx !== -1) {
                if (algo === 'LRU') {
                    stack = stack.filter(x => x !== idx);
                    stack.push(idx);
                }
                continue;
            }
            faults++;
            let empty = frames.indexOf(null);
            if (empty !== -1) {
                frames[empty] = page;
                if (algo === 'FIFO') queue.push(empty);
                if (algo === 'LRU') stack.push(empty);
            } else {
                if (algo === 'FIFO') {
                    let out = queue.shift();
                    frames[out] = page;
                    queue.push(out);
                } else if (algo === 'LRU') {
                    let out = stack.shift();
                    frames[out] = page;
                    stack.push(out);
                }
            }
        }
        return faults;
    }
    const fifoFaults = algoResults.FIFO !== null ? algoResults.FIFO : simulateAlgo('FIFO');
    const lruFaults = algoResults.LRU !== null ? algoResults.LRU : simulateAlgo('LRU');
    let best = fifoFaults < lruFaults ? 'FIFO' : (lruFaults < fifoFaults ? 'LRU' : 'Both performed equally');
    let reason = '';
    if (fifoFaults < lruFaults) {
        reason = 'FIFO had fewer page faults for this sequence, likely because the reference pattern favored older pages.';
    } else if (lruFaults < fifoFaults) {
        reason = 'LRU had fewer page faults for this sequence, as it adapts to recent usage and better predicts which pages will be used soon.';
    } else {
        reason = 'Both algorithms had the same number of faults for this sequence.';
    }
    const summaryDiv = document.getElementById('algo-summary');
    if (summaryDiv) {
        console.log('showAlgoSummary: fifoFaults=', fifoFaults, 'lruFaults=', lruFaults, 'best=', best);
        summaryDiv.style.display = 'block';
    summaryDiv.innerHTML = `<div class='summary-text'><b>FIFO:</b> ${fifoFaults} faults<br><b>LRU:</b> ${lruFaults} faults<br><b>Best:</b> ${best}<br><span class="summary-reason">${reason}</span></div>`;
        // Show chart container above the page table
        const chartContainer = document.getElementById('algo-chart-container');
        if (chartContainer) {
            chartContainer.style.display = 'block';
            try {
                renderAlgoChart(fifoFaults, lruFaults);
            } catch (err) {
                console.error('Chart render failed:', err);
            }
        }
        // Bring summary into view
        try { summaryDiv.scrollIntoView({ behavior: 'smooth', block: 'center' }); } catch(e) {}
    }
}

function renderAlgoChart(fifoFaults, lruFaults) {
    try {
        console.log('renderAlgoChart called with', fifoFaults, lruFaults);
        const container = document.getElementById('algo-chart-container');
        console.log('chart container element:', container);
        if (!container) {
            console.warn('No chart container found (#algo-chart-container)');
            return;
        }
    // Ensure container and summary are visible before rendering
    try { container.style.display = 'block'; container.style.visibility = 'visible'; container.style.height = container.style.height || '320px'; } catch(e) {}
    const summaryDiv = document.getElementById('algo-summary');
    if (summaryDiv) try { summaryDiv.style.display = 'block'; summaryDiv.style.visibility = 'visible'; } catch(e) {}
        console.log('Existing chartInstance:', chartInstance, 'Chart global:', typeof window.Chart);
        // Destroy previous Chart.js instance if present (before removing canvas)
        if (chartInstance) {
            try { chartInstance.destroy(); } catch (e) { console.warn('chart destroy failed', e); }
            chartInstance = null;
        }
        // Remove existing canvas children to start fresh
        Array.from(container.querySelectorAll('canvas')).forEach(c => c.remove());
    const canvas = document.createElement('canvas');
    canvas.id = 'algo-chart-full';
    // Ensure canvas has explicit drawing size matching container to avoid zero-size rendering
    const cWidth = container.clientWidth || 800;
    const cHeight = container.clientHeight || 320;
    canvas.width = Math.max(300, cWidth);
    canvas.height = Math.max(160, cHeight);
    canvas.style.width = '100%';
    canvas.style.height = '100%';
    container.appendChild(canvas);

        // If Chart.js is available, use it
        if (window.Chart && typeof window.Chart === 'function') {
            const ctx = canvas.getContext('2d');
            chartInstance = new Chart(ctx, {
                type: 'bar',
                data: {
                    labels: ['FIFO', 'LRU'],
                    datasets: [{
                        label: 'Page Faults',
                        data: [fifoFaults, lruFaults],
                        backgroundColor: ['#3e95cd', '#8e5ea2'],
                        borderRadius: 6,
                        barThickness: 'flex'
                    }]
                },
                options: {
                    responsive: true,
                    maintainAspectRatio: false,
                    scales: {
                        x: {
                            grid: { display: false },
                            ticks: { color: '#e6f4ff' },
                            title: { display: true, text: 'Algorithm', color: '#e6f4ff', font: { size: 12 } }
                        },
                        y: {
                            beginAtZero: true,
                            ticks: { precision: 0, color: '#e6f4ff' },
                            title: { display: true, text: 'Page Faults', color: '#e6f4ff', font: { size: 12 } }
                        }
                    },
                    plugins: {
                        legend: { display: false, labels: { color: '#e6f4ff' } },
                        title: { display: true, text: 'Algorithm Page Fault Comparison', font: { size: 18 }, color: '#e6f4ff' },
                        tooltip: { enabled: true }
                    }
                },
                plugins: [{
                    id: 'drawValues',
                    afterDatasetDraw(chart, args, options) {
                        const { ctx, data } = chart;
                        ctx.save();
                        // draw numeric labels in light color for visibility on dark background
                        ctx.fillStyle = '#e6f4ff';
                        ctx.font = '14px Arial';
                        const meta = chart.getDatasetMeta(0);
                        meta.data.forEach((bar, i) => {
                            const val = data.datasets[0].data[i];
                            const x = bar.x;
                            const y = bar.y - 8;
                            ctx.textAlign = 'center';
                            ctx.fillText(String(val), x, y);
                        });
                        ctx.restore();
                    }
                }]
            });
        } else {
            // Fallback: draw simple bars on canvas
            drawBarChartOnCanvas(canvas, fifoFaults, lruFaults);
        }
        // success - chart drawn (no extra message appended)
    } catch (err) {
        console.error('renderAlgoChart error', err);
        const summaryDiv = document.getElementById('algo-summary');
        if (summaryDiv) summaryDiv.insertAdjacentHTML('beforeend', `<div style="margin-top:8px;color:#b00020;">Chart error: ${err.message}</div>`);
    }
}

function drawBarChartOnCanvas(canvas, fifoFaults, lruFaults) {
    const ctx = canvas.getContext('2d');
    // use client size so CSS scaling is respected
    const w = canvas.clientWidth || canvas.width;
    const h = canvas.clientHeight || canvas.height;
    ctx.clearRect(0,0,w,h);
    // simple margins and bar dims
    const margin = 24;
    const barWidth = 60;
    const maxVal = Math.max(fifoFaults, lruFaults, 1);
    const scale = (h - margin*2) / maxVal;
    // FIFO bar
    const fifoH = fifoFaults * scale;
    ctx.fillStyle = '#3e95cd';
    ctx.fillRect(margin + 20, h - margin - fifoH, barWidth, fifoH);
    // LRU bar
    const lruH = lruFaults * scale;
    ctx.fillStyle = '#8e5ea2';
    ctx.fillRect(margin + 20 + barWidth + 30, h - margin - lruH, barWidth, lruH);
    // Labels and axis titles in light color for dark theme
    ctx.fillStyle = '#e6f4ff';
    ctx.font = '12px Arial';
    // X labels
    ctx.textAlign = 'center';
    ctx.fillText(`FIFO (${fifoFaults})`, margin + 20 + barWidth/2, h - margin + 14);
    ctx.fillText(`LRU (${lruFaults})`, margin + 20 + barWidth + 30 + barWidth/2, h - margin + 14);
    // Chart title
    ctx.font = '16px Arial';
    ctx.fillText('Algorithm Page Fault Comparison', w/2, 18);
    // Y-axis label (rotated)
    ctx.save();
    ctx.translate(12, h/2);
    ctx.rotate(-Math.PI/2);
    ctx.font = '12px Arial';
    ctx.fillText('Page Faults', 0, 0);
    ctx.restore();
}

function resetSimulation() {
    step = 0;
    ramFrames = Array(ramSize).fill(null);
    fifoQueue = [];
    lruStack = [];
    pageHits = 0;
    pageFaults = 0;
    nextStepBtn.disabled = false;
    renderVirtualMemory();
    renderPhysicalMemory();
    renderDisk();
    renderPageTable();
    updateIndicators('');
    // Hide/clear summary only if no algorithm results exist yet
    const summaryDiv = document.getElementById('algo-summary');
    const chartContainer = document.getElementById('algo-chart-container');
    if (algoResults.FIFO === null && algoResults.LRU === null) {
        if (summaryDiv) summaryDiv.innerHTML = '';
        if (chartContainer) chartContainer.style.display = 'none';
    }
    // If switching algorithm, don't clear the other result
    // But if both are null (first load or full reset), clear both
    if (algoResults.FIFO === null && algoResults.LRU === null) {
        algoResults = { FIFO: null, LRU: null };
    }
}

// --- Event Listeners ---
nextStepBtn.addEventListener('click', nextStep);
if (algoSelect) {
    algoSelect.addEventListener('change', (e) => {
        currentAlgo = e.target.value;
        resetSimulation();
    });
}

// --- Wire up new user-input UI ---
const seqInputEl = document.getElementById('sequence-input');
const presetSelect = document.getElementById('preset-select');
const startSimBtn = document.getElementById('start-sim');
const enableEditBtn = document.getElementById('enable-edit');
const inputErrorDiv = document.getElementById('input-error');

if (seqInputEl) {
    // Pre-fill with current sequence
    seqInputEl.value = pageSequence.join(',');
}

if (presetSelect) {
    presetSelect.addEventListener('change', (e) => {
        const val = e.target.value;
        if (val === 'chrome') {
            seqInputEl.value = '1,2,1,3,1,4,1,2,1,5,1,2,1';
        } else if (val === 'random') {
            // leave blank; Start will generate and fill
            seqInputEl.value = '';
        } else if (val === 'worst') {
            const unique = ramSize + 1;
            const seq = [];
            for (let i = 0; i < 12; i++) seq.push(i % unique);
            seqInputEl.value = seq.join(',');
        } else {
            // custom selected, leave current value
        }
    });
}

if (startSimBtn) startSimBtn.addEventListener('click', initFromUserInput);

if (enableEditBtn) enableEditBtn.addEventListener('click', () => {
    // Re-enable inputs for editing and reset simulation view
    inputErrorDiv.textContent = '';
    if (seqInputEl) seqInputEl.disabled = false;
    if (presetSelect) presetSelect.disabled = false;
    document.getElementById('start-sim').disabled = false;
    document.getElementById('enable-edit').disabled = true;
    // Reset simulation state and then disable Next Step until Start is pressed again
    resetSimulation();
    // resetSimulation enables Next Step; keep it disabled while editing
    nextStepBtn.disabled = true;
});

// Manual render-summary button (helps when summary disappears)
const renderSummaryBtn = document.getElementById('render-summary');
if (renderSummaryBtn) {
    renderSummaryBtn.addEventListener('click', () => {
        if (algoResults.FIFO === null && algoResults.LRU === null) {
            alert('No results available yet. Run both algorithms first to generate a comparison.');
            return;
        }
        // If both exist, show summary; if only one exists, still render what we have
        console.log('renderSummary clicked, algoResults=', algoResults);
        try {
            showAlgoSummary();
        } catch (err) {
            console.error('showAlgoSummary failed:', err);
            const summaryDiv = document.getElementById('algo-summary');
            if (summaryDiv) summaryDiv.textContent = 'Failed to render summary: ' + err.message;
        }
    });
}

// --- Initial Render ---
resetSimulation();