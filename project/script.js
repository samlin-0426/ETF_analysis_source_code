// Global state to store fetched data
let ETFs = [];
const rawETFData = {};
const chartData = {};
let roiChartInstance = null;
let currentMonths = 12;

// High contrast colors for Top 5 ETFs in the chart
const CHART_COLORS = ['#f43f5e', '#f59e0b', '#10b981', '#3b82f6', '#8b5cf6']; 

async function fetchETFData() {
    const loadingOverlay = document.getElementById('loadingOverlay');
    const downloadBtn = document.getElementById('downloadBtn');
    
    try {
        if (typeof allData === 'undefined') {
            throw new Error(`找不到資料庫，請先執行 update_data.bat 來下載最新 ETF 數據！`);
        }

        // Dynamically build ETF list from JSON keys and filter out leveraged/inverse ETFs
        ETFs = Object.keys(allData)
            .map(ticker => ({
                ticker: ticker,
                name: allData[ticker].etf_name || ticker.replace('.TW', '')
            }))
            .filter(etf => {
                // 排除槓桿(正2、L)、反向(反1、R)與期貨(期) ETF
                const isLeveraged = etf.name.includes('正2') || etf.name.includes('反1') || etf.name.includes('反2') || etf.name.includes('期');
                const isLeveragedTicker = etf.ticker.includes('L.TW') || etf.ticker.includes('R.TW');
                return !isLeveraged && !isLeveragedTicker;
            });

        ETFs.forEach(etf => {
            if (!allData[etf.ticker] || !allData[etf.ticker].chart.result) return;
            
            const result = allData[etf.ticker].chart.result[0];
            const timestamps = result.timestamp;
            const adjClose = result.indicators.adjclose[0].adjclose;
            
            // Clean up null values which sometimes appear in Yahoo Finance data
            const validData = [];
            for (let i = 0; i < timestamps.length; i++) {
                if (adjClose[i] !== null) {
                    validData.push({
                        date: new Date(timestamps[i] * 1000).toISOString().split('T')[0],
                        price: adjClose[i]
                    });
                }
            }

            if (validData.length === 0) return;

            rawETFData[etf.ticker] = {
                ticker: etf.ticker,
                name: etf.name,
                validData: validData
            };
        });

        // Initialize with 12 months default
        updateTimeframe(12);
        
        loadingOverlay.classList.add('hidden');
        downloadBtn.disabled = false;
        
    } catch (error) {
        console.error("Error fetching ETF data:", error);
        loadingOverlay.innerHTML = `<p style="color: #ef4444;">載入資料失敗，請確認已執行 start.bat。<br>錯誤訊息: ${error.message}</p>`;
    }
}

function updateTimeframe(months) {
    currentMonths = months;
    
    // Calculate cutoff date
    const cutoffDate = new Date();
    cutoffDate.setMonth(cutoffDate.getMonth() - months);
    const cutoffIso = cutoffDate.toISOString().split('T')[0];

    // Clear previous chartData
    for (const key in chartData) {
        delete chartData[key];
    }
    
    const availableETFs = ETFs.filter(etf => rawETFData[etf.ticker]);
    
    availableETFs.forEach(etf => {
        const raw = rawETFData[etf.ticker].validData;
        
        // Filter by date
        const filteredData = raw.filter(d => d.date >= cutoffIso);
        
        // Require at least 2 data points to calculate ROI
        if (filteredData.length < 2) return;
        
        const basePrice = filteredData[0].price;
        const roiData = filteredData.map(d => ({
            date: d.date,
            roi: ((d.price - basePrice) / basePrice) * 100
        }));
        
        chartData[etf.ticker] = {
            ticker: etf.ticker,
            name: etf.name,
            data: roiData,
            latestRoi: roiData[roiData.length - 1].roi,
            latestPrice: filteredData[filteredData.length - 1].price
        };
    });

    const sortedETFs = availableETFs
        .filter(etf => chartData[etf.ticker])
        .sort((a, b) => chartData[b.ticker].latestRoi - chartData[a.ticker].latestRoi);

    sortedETFs.forEach((etf, index) => {
        if (index < 5) {
            chartData[etf.ticker].color = CHART_COLORS[index];
        } else {
            chartData[etf.ticker].color = '#334155';
        }
    });

    renderChart(sortedETFs);
    renderStats(sortedETFs);
}

function renderChart(sortedETFs) {
    const ctx = document.getElementById('roiChart').getContext('2d');
    
    // Only take top 5 for the chart
    const top5ETFs = sortedETFs.slice(0, 5);
    if (top5ETFs.length === 0) return;
    
    // Find common dates using the #1 ETF as baseline
    const baseTicker = top5ETFs[0].ticker;
    const labels = chartData[baseTicker].data.map(d => d.date);
    
    const datasets = top5ETFs.map((etf, index) => {
        const data = chartData[etf.ticker].data;
        // Map data to match labels to handle missing days
        const dataMap = new Map(data.map(d => [d.date, d.roi]));
        const mappedData = labels.map(date => dataMap.get(date) || null);
        
        return {
            label: `${etf.name} (${etf.ticker.replace('.TW', '')}) - 第${index + 1}名`,
            data: mappedData,
            borderColor: chartData[etf.ticker].color,
            backgroundColor: 'transparent',
            borderWidth: 3,
            pointRadius: 0,
            pointHoverRadius: 6,
            tension: 0.1
        };
    });

    Chart.defaults.color = '#94a3b8';
    Chart.defaults.font.family = "'Inter', sans-serif";

    if (roiChartInstance) {
        roiChartInstance.destroy();
    }

    roiChartInstance = new Chart(ctx, {
        type: 'line',
        data: {
            labels: labels,
            datasets: datasets
        },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            interaction: {
                mode: 'index',
                intersect: false,
            },
            plugins: {
                legend: {
                    position: 'top',
                    labels: {
                        usePointStyle: true,
                        padding: 20,
                        font: { size: 13, weight: '500' }
                    }
                },
                tooltip: {
                    backgroundColor: 'rgba(15, 17, 26, 0.9)',
                    titleColor: '#f8fafc',
                    bodyColor: '#e2e8f0',
                    borderColor: 'rgba(255, 255, 255, 0.1)',
                    borderWidth: 1,
                    padding: 12,
                    callbacks: {
                        label: function(context) {
                            let label = context.dataset.label || '';
                            if (label) {
                                label += ': ';
                            }
                            if (context.parsed.y !== null) {
                                label += context.parsed.y.toFixed(2) + '%';
                            }
                            return label;
                        }
                    }
                }
            },
            scales: {
                x: {
                    grid: { color: 'rgba(255, 255, 255, 0.05)' },
                    ticks: { maxTicksLimit: 10 }
                },
                y: {
                    grid: { color: 'rgba(255, 255, 255, 0.05)' },
                    title: { display: true, text: '累積報酬率 (%)' },
                    ticks: {
                        callback: function(value) { return value + '%'; }
                    }
                }
            }
        }
    });
}

function renderStats(sortedETFs) {
    const grid = document.getElementById('statsGrid');
    grid.innerHTML = '';
    
    const timeLabel = currentMonths === 1 ? '近一個月' : currentMonths === 3 ? '近三個月' : currentMonths === 6 ? '近六個月' : '近一年';
    
    // Use DocumentFragment to prevent browser reflow lag
    const fragment = document.createDocumentFragment();
    
    sortedETFs.forEach((etf, index) => {
        const data = chartData[etf.ticker];
        const roi = data.latestRoi;
        const isPositive = roi >= 0;
        const colorClass = isPositive ? 'positive' : 'negative';
        const sign = isPositive ? '+' : '';
        const rank = index + 1;
        const isTop5 = rank <= 5;
        
        const card = document.createElement('div');
        // Use solid-panel instead of glass-panel for performance
        card.className = 'solid-panel stat-card';
        
        // Highlight top 5 cards differently
        const rankColor = isTop5 ? data.color : '#94a3b8';
        
        card.innerHTML = `
            <div class="stat-header">
                <span class="stat-title"><span style="color: ${rankColor}; font-weight: 800; font-size: 1.1em; margin-right: 12px; display: inline-block; width: 30px;">#${rank}</span>${etf.name}</span>
                <span class="stat-ticker">${etf.ticker.replace('.TW', '')}</span>
            </div>
            <div class="stat-details">
                <div class="stat-label">${timeLabel}報酬率<br>(現價: $${data.latestPrice.toFixed(2)})</div>
                <div class="stat-value ${colorClass}">
                    ${sign}${roi.toFixed(2)}%
                </div>
            </div>
        `;
        
        // Top 5 gets a thicker colored left border, others get a subtle default left border
        card.style.borderLeft = isTop5 ? `4px solid ${data.color}` : `4px solid transparent`;
        
        fragment.appendChild(card);
    });
    
    // Append all cards at once to prevent reflow lag
    grid.appendChild(fragment);
}

function downloadCSV() {
    const availableETFs = ETFs.filter(etf => chartData[etf.ticker]);
    if (availableETFs.length === 0) return;
    
    // Sort columns by ROI for the CSV as well
    const sortedETFs = [...availableETFs].sort((a, b) => chartData[b.ticker].latestRoi - chartData[a.ticker].latestRoi);
    
    const baseTicker = sortedETFs[0].ticker;
    const labels = chartData[baseTicker].data.map(d => d.date);
    
    // CSV Header
    let csvContent = "Date," + sortedETFs.map(e => `${e.name} (${e.ticker.replace('.TW', '')}) ROI (%)`).join(",") + "\n";
    
    // CSV Rows
    labels.forEach((date) => {
        const row = [date];
        sortedETFs.forEach(etf => {
            const dataMap = new Map(chartData[etf.ticker].data.map(d => [d.date, d.roi]));
            const val = dataMap.get(date);
            row.push(val !== undefined && val !== null ? val.toFixed(4) : '');
        });
        csvContent += row.join(",") + "\\n";
    });
    
    const blob = new Blob([new Uint8Array([0xEF, 0xBB, 0xBF]), csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.setAttribute("href", url);
    link.setAttribute("download", `taiwan_all_etf_roi_${new Date().toISOString().split('T')[0]}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
}

// Event Listeners
document.getElementById('downloadBtn').addEventListener('click', downloadCSV);

document.querySelectorAll('.time-btn').forEach(btn => {
    btn.addEventListener('click', (e) => {
        // Update active class
        document.querySelectorAll('.time-btn').forEach(b => b.classList.remove('active'));
        e.target.classList.add('active');
        
        // Trigger update
        const months = parseInt(e.target.dataset.months);
        updateTimeframe(months);
    });
});

// Initialize
document.addEventListener('DOMContentLoaded', () => {
    fetchETFData();
});
