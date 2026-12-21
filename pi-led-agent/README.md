# Raspberry Pi 5 LED agent

This small private HTTP service owns GPIO13 and the WS2812B strip. Node.js must be the only public-facing control API; do not expose this agent directly to the internet.

## Install on the Raspberry Pi 5

```bash
sudo mkdir -p /opt/remote-led-agent /var/lib/remote-led
sudo cp led_agent.py /opt/remote-led-agent/
sudo chmod 755 /opt/remote-led-agent/led_agent.py
sudo pip3 install Adafruit-Blinka-Raspberry-Pi5-Neopixel adafruit-circuitpython-pixelbuf --break-system-packages
sudo cp remote-led-agent.env.example /etc/remote-led-agent.env
sudo nano /etc/remote-led-agent.env
```

Generate a strong shared token:

```bash
openssl rand -hex 32
```

Put the same value in `/etc/remote-led-agent.env` as `LED_AGENT_TOKEN` and in the Node.js `.env` as `LED_BRIDGE_TOKEN`.

If Node.js runs on this same Pi, leave `LED_AGENT_HOST=127.0.0.1` and set `LED_BRIDGE_URL=http://127.0.0.1:8765`.

If Node.js runs on a VPS, use a private VPN such as Tailscale/WireGuard. Set `LED_AGENT_HOST=0.0.0.0`, set `LED_BRIDGE_URL=http://PI_TAILSCALE_IP:8765`, and firewall port 8765 so ONLY the VPS's private VPN address can connect. Never port-forward 8765 publicly.

Install systemd unit:

```bash
sudo cp remote-led-agent.service /etc/systemd/system/
sudo systemctl daemon-reload
sudo systemctl enable --now remote-led-agent
sudo systemctl status remote-led-agent
sudo journalctl -u remote-led-agent -f
```

The agent starts with LEDs OFF after reboot. It reports GPIO13 via `pinctrl get 13`; that is a software-level pin status, not an optical LED sensor.

## Test locally

```bash
TOKEN='your-token-here'
curl -H "Authorization: Bearer $TOKEN" http://127.0.0.1:8765/status
curl -X POST -H "Authorization: Bearer $TOKEN" -H 'Content-Type: application/json' \
  -d '{"action":"on"}' http://127.0.0.1:8765/command
```
