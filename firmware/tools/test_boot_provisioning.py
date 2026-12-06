from pathlib import Path
import subprocess


ROOT = Path(__file__).resolve().parents[1]


def test_setup_opens_provisioning_before_normal_wifi():
    main = (ROOT / 'src/main.cpp').read_text(encoding='utf-8')
    setup = main.split('void setup() {', 1)[1]
    before_sta = setup.split('WiFi.onEvent(onWiFiEvent)', 1)[0]
    assert 'if (provisioningBegin())' in before_sta
    assert 'while (provisioningActive())' in before_sta
    assert 'PIN_BOOT_BUTTON' not in main


def test_provisioning_exit_keeps_wifi_config_and_does_not_reboot(tmp_path):
    source = (ROOT / 'src/wifi_provision.cpp').read_text(encoding='utf-8')
    loop = 'void provisioningLoop(' + source.split('void provisioningLoop(', 1)[1]
    harness = tmp_path / 'provisioning.cpp'
    harness.write_text(r'''
#include <cassert>

static unsigned long clockMs;
static unsigned long g_apStartedAt = 1000;
static unsigned long g_pendingConnectAt;
static bool g_active;
static struct { bool provisioned; } g_config;
static struct { void handleClient() {} void stop() {} } server;
constexpr int WIFI_OFF = 0;
static struct { void mode(int) {} void scanDelete() {} } WiFi;
static struct { void println(const char *) {} } Serial;
unsigned long millis() { return clockMs; }
void updateStatusLed() {}
''' + loop + r'''
int main() {
    constexpr unsigned long timeout = 120000;
    g_active = true;
    clockMs = g_apStartedAt + timeout;
    provisioningLoop(timeout);
    assert(g_active); // No credentials: keep the hotspot available.

    g_config.provisioned = true;
    --clockMs;
    provisioningLoop(timeout);
    assert(g_active);
    ++clockMs;
    provisioningLoop(timeout);
    assert(!g_active && g_config.provisioned); // Timeout keeps saved Wi-Fi.

    g_active = true;
    g_pendingConnectAt = clockMs + 800;
    provisioningLoop(timeout);
    assert(g_active); // Give the HTTP response time to go out, even past timeout.
    clockMs += 800;
    provisioningLoop(timeout);
    assert(!g_active && g_config.provisioned); // Setup can now connect without a reboot.
}
''', encoding='utf-8')
    binary = tmp_path / 'provisioning'
    subprocess.run(['c++', '-std=c++11', str(harness), '-o', str(binary)], check=True)
    subprocess.run([str(binary)], check=True)
