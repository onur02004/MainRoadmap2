#!/usr/bin/env python3
"""Private HTTP bridge for Raspberry Pi 5 WS2812B LEDs.
Run on the Pi only. Protect with a long random bearer token and a private network.
"""
import json, os, re, subprocess, threading, time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

import board
import adafruit_pixelbuf
from adafruit_raspberry_pi5_neopixel_write import neopixel_write

HOST = os.getenv('LED_AGENT_HOST', '127.0.0.1')
PORT = int(os.getenv('LED_AGENT_PORT', '8765'))
TOKEN = os.getenv('LED_AGENT_TOKEN', '')
LED_COUNT = int(os.getenv('LED_COUNT', '200'))
FIRST_LED = int(os.getenv('FIRST_LED', '32'))
BRIGHTNESS_MAX = int(os.getenv('LED_BRIGHTNESS_MAX', '20'))
PIN = board.D13
STATE_FILE = Path(os.getenv('LED_STATE_FILE', '/var/lib/remote-led/state.json'))
LOCK = threading.RLock()
ERRORS = []
PRESETS = {
    'warm': (255, 147, 65), 'candle': (255, 180, 95), 'soft': (255, 210, 140),
    'white': (255, 220, 180), 'red': (255, 0, 0), 'green': (0, 255, 0),
    'blue': (0, 80, 255), 'purple': (160, 50, 255), 'pink': (255, 70, 140)
}

class Pi5Pixelbuf(adafruit_pixelbuf.PixelBuf):
    def __init__(self, pin, size, **kwargs):
        self._pin = pin
        super().__init__(size=size, **kwargs)
    def _transmit(self, buf):
        neopixel_write(self._pin, buf)

pixels = Pi5Pixelbuf(PIN, LED_COUNT, auto_write=False, brightness=0.15, byteorder='GRB')
state = {'power': False, 'brightness': 15, 'color': [255, 147, 65], 'updatedAt': None}

def record_error(message):
    ERRORS.insert(0, str(message)[:240]); del ERRORS[8:]

def persist():
    STATE_FILE.parent.mkdir(parents=True, exist_ok=True)
    temp = STATE_FILE.with_suffix('.tmp')
    temp.write_text(json.dumps(state), encoding='utf-8')
    os.replace(temp, STATE_FILE)

def load_state():
    try:
        saved = json.loads(STATE_FILE.read_text(encoding='utf-8'))
        if isinstance(saved.get('power'), bool): state['power'] = saved['power']
        if isinstance(saved.get('brightness'), int) and 1 <= saved['brightness'] <= BRIGHTNESS_MAX: state['brightness'] = saved['brightness']
        color = saved.get('color')
        if isinstance(color, list) and len(color) == 3 and all(type(v) is int and 0 <= v <= 255 for v in color): state['color'] = color
    except FileNotFoundError: pass
    except Exception as exc: record_error(f'State dosyası okunamadı: {exc}')

def render_strip():
    pixels.fill((0, 0, 0))
    if state['power']:
        for index in range(FIRST_LED, LED_COUNT): pixels[index] = tuple(state['color'])
    pixels.brightness = state['brightness'] / 100
    pixels.show()
    state['updatedAt'] = time.time()
    persist()

def gpio_status():
    try:
        result = subprocess.run(['pinctrl', 'get', '13'], capture_output=True, text=True, timeout=1.5, check=False)
        line = (result.stdout or result.stderr).strip().splitlines()
        detail = line[0] if line else 'pinctrl çıktı vermedi'
        if result.returncode != 0: return {'available': False, 'mode': 'Hata', 'detail': detail}
        # The PIO peripheral can temporarily own the pin during NeoPixel transmission.
        mode = 'PIO aktif' if 'PIO' in detail else ('Output' if 'output' in detail else 'GPIO erişilebilir')
        return {'available': True, 'mode': mode, 'detail': detail}
    except Exception as exc:
        return {'available': False, 'mode': 'Hata', 'detail': str(exc)}

class Handler(BaseHTTPRequestHandler):
    server_version = 'RemoteLedAgent/1.0'
    def log_message(self, fmt, *args):
        # Keep access logs out of stdout; systemd journal still captures errors below.
        return
    def send_json(self, status, payload):
        body = json.dumps(payload).encode('utf-8')
        self.send_response(status); self.send_header('Content-Type','application/json; charset=utf-8')
        self.send_header('Content-Length', str(len(body))); self.send_header('Cache-Control','no-store')
        self.end_headers(); self.wfile.write(body)
    def authorized(self):
        supplied = self.headers.get('Authorization', '')
        import hmac
        return bool(TOKEN) and hmac.compare_digest(supplied, f'Bearer {TOKEN}')
    def do_GET(self):
        if not self.authorized(): return self.send_json(401, {'status':'error','message':'Unauthorized'})
        if self.path != '/status': return self.send_json(404, {'status':'error','message':'Not found'})
        with LOCK:
            gpio = gpio_status()
            self.send_json(200, {'status':'success','agent':{'status':'ok','version':'1.0.0'},'power':state['power'],
                'brightness':state['brightness'],'color':state['color'],'ledCount':LED_COUNT,
                'activeLedCount':LED_COUNT-FIRST_LED,'gpio':gpio,'errors':ERRORS[:5], 'updatedAt':state['updatedAt']})
    def do_POST(self):
        if not self.authorized(): return self.send_json(401, {'status':'error','message':'Unauthorized'})
        if self.path != '/command': return self.send_json(404, {'status':'error','message':'Not found'})
        try:
            length = int(self.headers.get('Content-Length','0'))
            if length <= 0 or length > 2048: return self.send_json(400, {'status':'error','message':'Invalid body size'})
            payload = json.loads(self.rfile.read(length))
            action = payload.get('action')
            with LOCK:
                if action == 'on': state['power'] = True
                elif action == 'off': state['power'] = False
                elif action == 'toggle': state['power'] = not state['power']
                elif action == 'brightness':
                    value = payload.get('brightness')
                    if type(value) is not int or not 1 <= value <= BRIGHTNESS_MAX: return self.send_json(400, {'status':'error','message':f'Brightness must be 1-{BRIGHTNESS_MAX}'})
                    state['brightness'] = value
                elif action == 'color':
                    color = payload.get('color')
                    if not isinstance(color, list) or len(color) != 3 or any(type(v) is not int or not 0 <= v <= 255 for v in color):
                        return self.send_json(400, {'status':'error','message':'RGB must contain three integers from 0 to 255'})
                    state['color'] = color
                else: return self.send_json(400, {'status':'error','message':'Unsupported action'})
                try: render_strip()
                except Exception as exc:
                    record_error(f'LED aktarımı başarısız: {exc}')
                    return self.send_json(503, {'status':'error','message':'LED sürücüsü komutu uygulayamadı.'})
                return self.send_json(200, {'status':'success', **state, 'ledCount':LED_COUNT, 'activeLedCount':LED_COUNT-FIRST_LED})
        except (ValueError, json.JSONDecodeError): return self.send_json(400, {'status':'error','message':'Invalid JSON'})
        except Exception as exc:
            record_error(exc); return self.send_json(500, {'status':'error','message':'Internal LED agent error'})

if __name__ == '__main__':
    if not TOKEN or len(TOKEN) < 32: raise SystemExit('LED_AGENT_TOKEN must be a random secret of at least 32 characters.')
    load_state()
    # Always boot dark; saved state is retained for UI but never auto-energizes LEDs after reboot.
    state['power'] = False
    try: render_strip()
    except Exception as exc: record_error(f'Başlangıçta LED kapatma başarısız: {exc}')
    server = ThreadingHTTPServer((HOST, PORT), Handler)
    server.daemon_threads = True
    print(f'Remote LED agent listening on {HOST}:{PORT}', flush=True)
    try: server.serve_forever(poll_interval=0.5)
    except KeyboardInterrupt: pass
    finally:
        with LOCK:
            try:
                state['power'] = False; render_strip()
            except Exception as exc: record_error(exc)
        server.server_close()
