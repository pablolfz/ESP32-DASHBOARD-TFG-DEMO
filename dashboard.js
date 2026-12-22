let chart1, chart2, chart3, chartVibTotal, chartVibPolar, chartModal;
let datosTemperaturasDemo = [];
let capturasVibracionDemo = {};

document.addEventListener('DOMContentLoaded', () => {
    datosTemperaturasDemo = generarDatosTemperaturas();
    capturasVibracionDemo = generarDatosVibraciones();

    initCharts();
    cargarTemperaturasDemo();
    inicializarListaVibraciones();
});

// Generador pseudoaleatorio determinista para curvas realistas y reproducibles
function crearGenerador(semilla) {
    return function () {
        let t = (semilla += 0x6D2B79F5);
        t = Math.imul(t ^ (t >>> 15), t | 1);
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

// --- 1. GENERACIÓN DE DATOS DE MUESTRA ---
function generarDatosTemperaturas() {
    const rand = crearGenerador(42);
    const ahora = Date.now();
    const registros = [];

    const estaciones = {
        E1: { tBase: 22.0, hBase: 47.0, sondas: [21.4, 22.1, 22.6, 23.2], rssi: -64 },
        E2: { tBase: 17.5, hBase: 62.0, sondas: [16.8, 17.3, 18.0, 18.6], rssi: -76 },
        E3: { tBase: 19.6, hBase: 53.0, sondas: [19.0, 19.5, 20.1, 20.7], rssi: -83 }
    };

    // 49 muestras por estación (últimas 12 horas en intervalos de 15 minutos)
    for (let step = 0; step < 49; step++) {
        const ts = new Date(ahora - (48 - step) * 15 * 60 * 1000).toISOString();
        const fase = (step / 48) * Math.PI;

        Object.entries(estaciones).forEach(([id, cfg]) => {
            const onda = Math.sin(fase) * 1.4;
            const ruido = (amp) => (rand() - 0.5) * 2 * amp;

            registros.push({
                timestamp: ts,
                device_id: id,
                t_aht: +(cfg.tBase + onda + ruido(0.15)).toFixed(1),
                h_aht: +(cfg.hBase - onda * 2.1 + ruido(0.5)).toFixed(1),
                t1: +(cfg.sondas[0] + onda * 0.8 + ruido(0.1)).toFixed(1),
                t2: +(cfg.sondas[1] + onda * 0.85 + ruido(0.1)).toFixed(1),
                t3: +(cfg.sondas[2] + onda * 0.9 + ruido(0.1)).toFixed(1),
                t4: +(cfg.sondas[3] + onda * 0.95 + ruido(0.1)).toFixed(1),
                rssi: Math.round(cfg.rssi + ruido(2))
            });
        });
    }

    return registros;
}

function generarDatosVibraciones() {
    const rand = crearGenerador(108);
    const freq = 5000;
    const nPuntos = 600; // 120 ms a 5000 Hz
    const ahora = Date.now();

    const definiciones = [
        { id: 'CAP_DEMO_01', desc: 'Impacto mecánico amortiguado', fecha: new Date(ahora - 3600 * 1000).toISOString(), tipo: 'impacto' },
        { id: 'CAP_DEMO_02', desc: 'Vibración estructural 120 Hz', fecha: new Date(ahora - 4 * 3600 * 1000).toISOString(), tipo: 'continua' },
        { id: 'CAP_DEMO_03', desc: 'Pulso de excitación triaxial', fecha: new Date(ahora - 9 * 3600 * 1000).toISOString(), tipo: 'pulso' }
    ];

    const capturas = {};

    definiciones.forEach(def => {
        const v1 = [], v2 = [], v3 = [];
        const ruido = () => (rand() - 0.5) * 0.08;

        for (let i = 0; i < nPuntos; i++) {
            const t = i / freq;
            if (def.tipo === 'impacto') {
                const env = Math.exp(-32 * t);
                v1.push(+(1.85 * env * Math.sin(2 * Math.PI * 180 * t) + ruido()).toFixed(4));
                v2.push(+(1.25 * env * Math.sin(2 * Math.PI * 180 * t + 0.7) + ruido()).toFixed(4));
                v3.push(+(0.80 * env * Math.cos(2 * Math.PI * 240 * t) + ruido()).toFixed(4));
            } else if (def.tipo === 'continua') {
                v1.push(+(0.95 * Math.sin(2 * Math.PI * 120 * t) + 0.25 * Math.sin(2 * Math.PI * 360 * t) + ruido()).toFixed(4));
                v2.push(+(0.70 * Math.sin(2 * Math.PI * 120 * t + 1.1) + ruido()).toFixed(4));
                v3.push(+(0.45 * Math.cos(2 * Math.PI * 120 * t) + ruido()).toFixed(4));
            } else {
                const tShift = Math.max(0, t - 0.025);
                const env = t >= 0.025 ? Math.exp(-55 * tShift) : 0;
                v1.push(+(2.10 * env * Math.sin(2 * Math.PI * 320 * tShift) + ruido()).toFixed(4));
                v2.push(+(1.50 * env * Math.sin(2 * Math.PI * 320 * tShift + 0.5) + ruido()).toFixed(4));
                v3.push(+(1.10 * env * Math.sin(2 * Math.PI * 410 * tShift) + ruido()).toFixed(4));
            }
        }

        capturas[def.id] = {
            id: def.id,
            descripcion: def.desc,
            fecha: def.fecha,
            device_id: 'ESP32_Triaxial',
            frecuencia: freq,
            v1,
            v2,
            v3
        };
    });

    return capturas;
}

// --- 2. INICIALIZACIÓN DE GRÁFICAS ---
function initCharts() {
    const getOptions = (yTitle, isTime = true) => ({
        responsive: true,
        maintainAspectRatio: false,
        scales: {
            x: {
                type: isTime ? 'time' : 'linear',
                time: isTime ? { unit: 'minute', displayFormats: { minute: 'HH:mm' } } : {},
                ticks: { font: { size: 14 } },
                title: { display: true, text: isTime ? 'Hora' : 'Tiempo (ms)', font: { size: 16, weight: 'bold' } }
            },
            y: {
                ticks: { font: { size: 14 } },
                title: { display: true, text: yTitle, font: { size: 16, weight: 'bold' } }
            },
            y1: {
                display: isTime, position: 'right', min: 0, max: 100,
                ticks: { font: { size: 14 }, color: '#3498db' },
                title: { display: true, text: 'Hum (%)', font: { size: 16, weight: 'bold' } },
                grid: { drawOnChartArea: false }
            }
        },
        plugins: {
            zoom: {
                zoom: {
                    wheel: { enabled: false }, // Zoom controlado únicamente con botones
                    drag: { enabled: false },
                    mode: 'x'
                },
                pan: { enabled: true, mode: 'x' }
            },
            legend: { labels: { font: { size: 12 } } }
        }
    });

    chart1 = new Chart(document.getElementById('chart1').getContext('2d'), { type: 'line', data: { datasets: [] }, options: getOptions('Temp (°C)') });
    chart2 = new Chart(document.getElementById('chart2').getContext('2d'), { type: 'line', data: { datasets: [] }, options: getOptions('Temp (°C)') });
    chart3 = new Chart(document.getElementById('chart3').getContext('2d'), { type: 'line', data: { datasets: [] }, options: getOptions('Temp (°C)') });

    chartVibTotal = new Chart(document.getElementById('chartVibTotal').getContext('2d'), {
        type: 'line',
        data: { datasets: [] },
        options: { ...getOptions('Amplitud (V)', false), animation: false, parsing: false, normalized: true }
    });

    chartVibPolar = new Chart(document.getElementById('chartVibPolar').getContext('2d'), {
        type: 'line',
        data: { datasets: [] },
        options: { ...getOptions('Amplitud Separada (V)', false), animation: false, parsing: false, normalized: true }
    });

    chartModal = new Chart(document.getElementById('chartModal').getContext('2d'), { type: 'line', data: { datasets: [] }, options: getOptions('Valores') });
}

// --- 3. PINTADO DE DATOS DE TEMPERATURA ---
function cargarTemperaturasDemo() {
    document.getElementById('currentTime').textContent =
        "Modo Demo · Datos de muestra cargados (" + new Date().toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' }) + ")";

    const charts = [chart1, chart2, chart3];

    [1, 2, 3].forEach(num => {
        const deviceData = datosTemperaturasDemo
            .filter(i => String(i.device_id).includes(num.toString()))
            .sort((a, b) => new Date(a.timestamp) - new Date(b.timestamp));

        if (deviceData.length > 0) {
            const d = deviceData[deviceData.length - 1];
            const set = (id, val) => {
                const el = document.getElementById(id);
                if (el) el.textContent = (val !== undefined && val !== null) ? Number(val).toFixed(1) : "--";
            };

            set(`d${num}-t`, d.t_aht);
            set(`d${num}-h`, d.h_aht);
            set(`d${num}-s1`, d.t1);
            set(`d${num}-s2`, d.t2);
            set(`d${num}-s3`, d.t3);
            set(`d${num}-s4`, d.t4);
            if (document.getElementById(`d${num}-rssi`)) {
                document.getElementById(`d${num}-rssi`).textContent = d.rssi ?? "--";
            }

            const cObj = charts[num - 1];
            cObj.data.datasets = [
                { label: 'Ambiente', data: deviceData.map(i => ({ x: new Date(i.timestamp), y: i.t_aht })), borderColor: '#f1c40f', yAxisID: 'y', tension: 0.25 },
                { label: 'S1', data: deviceData.map(i => ({ x: new Date(i.timestamp), y: i.t1 })), borderColor: '#e67e22', tension: 0.25 },
                { label: 'S2', data: deviceData.map(i => ({ x: new Date(i.timestamp), y: i.t2 })), borderColor: '#9b59b6', tension: 0.25 },
                { label: 'S3', data: deviceData.map(i => ({ x: new Date(i.timestamp), y: i.t3 })), borderColor: '#00acc1', tension: 0.25 },
                { label: 'S4', data: deviceData.map(i => ({ x: new Date(i.timestamp), y: i.t4 })), borderColor: '#1abc9c', tension: 0.25 },
                { label: 'Humedad', data: deviceData.map(i => ({ x: new Date(i.timestamp), y: i.h_aht })), borderColor: '#3498db', yAxisID: 'y1', borderDash: [5, 5], tension: 0.25 }
            ];
            cObj.update('none');
        }
    });
}

// --- 4. LÓGICA PIEZOELÉCTRICO ---
function inicializarListaVibraciones() {
    const lista = Object.values(capturasVibracionDemo).sort((a, b) => new Date(b.fecha) - new Date(a.fecha));
    const select = document.getElementById('select-vibraciones');

    select.innerHTML = lista.map(v =>
        `<option value="${v.id}">${v.descripcion} (${new Date(v.fecha).toLocaleString('es-ES')})</option>`
    ).join('');

    if (lista.length > 0) {
        cargarVibracionHistorica();
    }
}

function cargarVibracionHistorica() {
    const id = document.getElementById('select-vibraciones').value;
    const data = capturasVibracionDemo[id];
    if (!data) return;

    const freq = data.frecuencia || 5000;
    const tStep = (1 / freq) * 1000;

    chartVibTotal.options.plugins.title = {
        display: true,
        text: `Frecuencia de muestreo: ${freq} Hz`,
        font: { size: 14 }
    };

    chartVibTotal.data.datasets = [
        { label: 'Sensor 1', data: data.v1.map((y, i) => ({ x: i * tStep, y })), borderColor: '#e74c3c', borderWidth: 1.2, pointRadius: 0 },
        { label: 'Sensor 2', data: data.v2.map((y, i) => ({ x: i * tStep, y })), borderColor: '#2ecc71', borderWidth: 1.2, pointRadius: 0 },
        { label: 'Sensor 3', data: data.v3.map((y, i) => ({ x: i * tStep, y })), borderColor: '#3498db', borderWidth: 1.2, pointRadius: 0 }
    ];

    chartVibPolar.data.datasets = [];
    const colores = ['#e74c3c', '#2ecc71', '#3498db'];
    const senales = [data.v1, data.v2, data.v3];

    senales.forEach((v, idx) => {
        chartVibPolar.data.datasets.push({
            label: `S${idx + 1} (+)`,
            data: v.map((y, i) => ({ x: i * tStep, y: y > 0 ? y : 0 })),
            borderColor: colores[idx], borderWidth: 1.2, pointRadius: 0
        });
        chartVibPolar.data.datasets.push({
            label: `S${idx + 1} (-)`,
            data: v.map((y, i) => ({ x: i * tStep, y: y < 0 ? y : 0 })),
            borderColor: colores[idx], borderDash: [5, 5], borderWidth: 1.2, pointRadius: 0
        });
    });

    chartVibTotal.resetZoom();
    chartVibPolar.resetZoom();
    chartVibTotal.update('none');
    chartVibPolar.update('none');
}

// --- 5. GENERACIÓN Y DESCARGA DE CSV (MISMO FORMATO QUE FLASK) ---
function descargarArchivoCSV(contenido, nombreArchivo) {
    const blob = new Blob([contenido], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = nombreArchivo;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
}

function descargarCSVTemperaturas() {
    const filas = [
        ['Fecha', 'Estacion', 'T_Amb', 'H_Amb', 'S1', 'S2', 'S3', 'S4', 'RSSI'].join(',')
    ];

    datosTemperaturasDemo.forEach(i => {
        filas.push([
            i.timestamp,
            i.device_id,
            i.t_aht,
            i.h_aht,
            i.t1,
            i.t2,
            i.t3,
            i.t4,
            i.rssi
        ].join(','));
    });

    descargarArchivoCSV(filas.join('\n') + '\n', 'Historico_Completo.csv');
}

function descargarCSVVibracion() {
    const id = document.getElementById('select-vibraciones').value;
    const muestra = capturasVibracionDemo[id];
    if (!muestra) return alert("Selecciona una muestra primero");

    const lineas = [
        `Modo: ${muestra.device_id}, Frecuencia: ${muestra.frecuencia}`,
        ['V1', 'V2', 'V3'].join(',')
    ];

    const maxLen = Math.max(muestra.v1.length, muestra.v2.length, muestra.v3.length);
    for (let i = 0; i < maxLen; i++) {
        lineas.push([
            muestra.v1[i] ?? 0,
            muestra.v2[i] ?? 0,
            muestra.v3[i] ?? 0
        ].join(','));
    }

    descargarArchivoCSV(lineas.join('\n') + '\n', `Vibracion_${id}.csv`);
}

// --- 6. CONTROLES DE ZOOM, VISOR E IMAGEN ---
function hacerZoom(chart, porcentaje) {
    chart.zoom(porcentaje);
}

function abrirMaxivisor(chartOrigen, titulo) {
    document.getElementById('modal-visor').style.display = 'block';
    document.getElementById('titulo-visor').textContent = titulo;

    const esTiempo = chartOrigen.options.scales.x.type === 'time';
    chartModal.options.scales.x.type = chartOrigen.options.scales.x.type;
    chartModal.options.scales.x.title.text = esTiempo ? 'Hora' : 'Tiempo (ms)';
    chartModal.options.scales.y.title.text = chartOrigen.options.scales.y.title.text;
    chartModal.options.scales.y1.display = esTiempo;

    chartModal.data = JSON.parse(JSON.stringify(chartOrigen.data));
    if (esTiempo) {
        chartModal.data.datasets.forEach(ds => {
            ds.data.forEach(p => { p.x = new Date(p.x); });
        });
    }

    setTimeout(() => {
        chartModal.resetZoom();
        chartModal.update('none');
    }, 100);
}

function moveChart(chart, offset) {
    const scale = chart.scales.x;
    const range = scale.max - scale.min;
    chart.options.scales.x.min = scale.min + (range * offset);
    chart.options.scales.x.max = scale.max + (range * offset);
    chart.update('none');
}

function descargarImagen(chart, nombre) {
    const link = document.createElement('a');
    link.download = `${nombre}_${new Date().getTime()}.png`;
    link.href = chart.toBase64Image();
    link.click();
}

function cerrarVisor() {
    document.getElementById('modal-visor').style.display = 'none';
}
