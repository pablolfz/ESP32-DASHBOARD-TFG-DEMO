from flask import Flask, jsonify, render_template, make_response
from datetime import datetime, timedelta
import os, csv, io, math, random

app = Flask(__name__)

# --- GENERADOR DE DATOS DE MUESTRA (DEMO) ---
def generar_datos_demo():
    random.seed(42)  # Datos consistentes en cada reinicio
    ahora = datetime.utcnow()
    lecturas = []

    config_estaciones = {
        "E1": {"t_base": 22.0, "h_base": 47.0, "sondas": [21.4, 22.1, 22.6, 23.2], "rssi": -64},
        "E2": {"t_base": 17.5, "h_base": 62.0, "sondas": [16.8, 17.3, 18.0, 18.6], "rssi": -76},
        "E3": {"t_base": 19.6, "h_base": 53.0, "sondas": [19.0, 19.5, 20.1, 20.7], "rssi": -83},
    }

    # 49 puntos por estación (últimas 12 horas, intervalos de 15 minutos)
    for step in range(49):
        ts = (ahora - timedelta(minutes=15 * (48 - step))).isoformat() + "Z"
        fase = (step / 48.0) * math.pi

        for est_id, cfg in config_estaciones.items():
            onda_diurna = math.sin(fase) * 1.4
            t_amb = round(cfg["t_base"] + onda_diurna + random.uniform(-0.15, 0.15), 1)
            h_amb = round(cfg["h_base"] - onda_diurna * 2.1 + random.uniform(-0.5, 0.5), 1)

            lecturas.append({
                "timestamp": ts,
                "device_id": est_id,
                "t_aht": t_amb,
                "h_aht": h_amb,
                "t1": round(cfg["sondas"][0] + onda_diurna * 0.8 + random.uniform(-0.1, 0.1), 1),
                "t2": round(cfg["sondas"][1] + onda_diurna * 0.85 + random.uniform(-0.1, 0.1), 1),
                "t3": round(cfg["sondas"][2] + onda_diurna * 0.9 + random.uniform(-0.1, 0.1), 1),
                "t4": round(cfg["sondas"][3] + onda_diurna * 0.95 + random.uniform(-0.1, 0.1), 1),
                "rssi": cfg["rssi"] + random.randint(-2, 2)
            })

    # 3 capturas piezoeléctricas triaxiales (5000 Hz, 600 puntos = 120 ms)
    freq = 5000
    n_puntos = 600
    vibraciones = {}

    capturas_meta = [
        ("CAP_DEMO_01", "Impacto mecánico amortiguado", ahora - timedelta(hours=1), "impacto"),
        ("CAP_DEMO_02", "Vibración estructural 120 Hz", ahora - timedelta(hours=4), "continua"),
        ("CAP_DEMO_03", "Pulso de excitación triaxial", ahora - timedelta(hours=9), "pulso"),
    ]

    for cap_id, desc, fecha, tipo in capturas_meta:
        v1, v2, v3 = [], [], []
        for i in range(n_puntos):
            t = i / freq
            ruido = lambda: random.uniform(-0.04, 0.04)

            if tipo == "impacto":
                env = math.exp(-32 * t)
                v1.append(round(1.85 * env * math.sin(2 * math.pi * 180 * t) + ruido(), 4))
                v2.append(round(1.25 * env * math.sin(2 * math.pi * 180 * t + 0.7) + ruido(), 4))
                v3.append(round(0.80 * env * math.cos(2 * math.pi * 240 * t) + ruido(), 4))
            elif tipo == "continua":
                v1.append(round(0.95 * math.sin(2 * math.pi * 120 * t) + 0.25 * math.sin(2 * math.pi * 360 * t) + ruido(), 4))
                v2.append(round(0.70 * math.sin(2 * math.pi * 120 * t + 1.1) + ruido(), 4))
                v3.append(round(0.45 * math.cos(2 * math.pi * 120 * t) + ruido(), 4))
            else:
                t_shift = max(0.0, t - 0.025)
                env = math.exp(-55 * t_shift) if t >= 0.025 else 0.0
                v1.append(round(2.10 * env * math.sin(2 * math.pi * 320 * t_shift) + ruido(), 4))
                v2.append(round(1.50 * env * math.sin(2 * math.pi * 320 * t_shift + 0.5) + ruido(), 4))
                v3.append(round(1.10 * env * math.sin(2 * math.pi * 410 * t_shift) + ruido(), 4))

        vibraciones[cap_id] = {
            "id": cap_id,
            "descripcion": desc,
            "timestamp": fecha.isoformat() + "Z",
            "device_id": "ESP32_Triaxial_Demo",
            "frecuencia": freq,
            "v1": v1,
            "v2": v2,
            "v3": v3
        }

    return lecturas, vibraciones

DEMO_TEMPS, DEMO_VIBS = generar_datos_demo()

# --- RUTAS DE NAVEGACIÓN ---
@app.route('/')
def index():
    return render_template('index.html')

# --- API DEMO TEMPERATURAS ---
@app.route('/api/history')
def get_history():
    return jsonify(DEMO_TEMPS)

@app.route('/api/download_csv')
def download_csv():
    output = io.StringIO()
    writer = csv.writer(output)
    writer.writerow(['Fecha', 'Estacion', 'T_Amb', 'H_Amb', 'S1', 'S2', 'S3', 'S4', 'RSSI'])

    for i in DEMO_TEMPS:
        writer.writerow([
            i['timestamp'], i['device_id'], i['t_aht'], i['h_aht'],
            i['t1'], i['t2'], i['t3'], i['t4'], i['rssi']
        ])

    res = make_response(output.getvalue())
    res.headers["Content-Disposition"] = "attachment; filename=Historico_Demo.csv"
    res.headers["Content-type"] = "text/csv"
    return res

# --- API DEMO PIEZOELÉCTRICO ---
@app.route('/api/vibrations/list')
def list_vibrations():
    lista = [
        {"id": k, "fecha": v["timestamp"], "descripcion": v["descripcion"]}
        for k, v in DEMO_VIBS.items()
    ]
    lista.sort(key=lambda x: x['fecha'], reverse=True)
    return jsonify(lista)

@app.route('/api/vibrations/get/<id>')
def get_vibration_detail(id):
    muestra = DEMO_VIBS.get(id)
    if not muestra:
        return jsonify({"error": "Muestra no encontrada"}), 404
    return jsonify(muestra)

@app.route('/api/vibrations/download_csv/<id>')
def download_vibration_csv(id):
    muestra = DEMO_VIBS.get(id)
    if not muestra:
        return "Muestra no encontrada", 404

    output = io.StringIO()
    output.write(f"Modo: {muestra['device_id']}, Frecuencia: {muestra['frecuencia']}\n")

    writer = csv.writer(output)
    writer.writerow(['V1', 'V2', 'V3'])

    for i in range(len(muestra['v1'])):
        writer.writerow([muestra['v1'][i], muestra['v2'][i], muestra['v3'][i]])

    response = make_response(output.getvalue())
    response.headers["Content-Disposition"] = f"attachment; filename=Vibracion_{id}.csv"
    response.headers["Content-type"] = "text/csv"
    return response

if __name__ == '__main__':
    port = int(os.environ.get('PORT', 10000))
    app.run(host='0.0.0.0', port=port, debug=True)
