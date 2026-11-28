import time, json
from selenium import webdriver
from selenium.webdriver.firefox.options import Options
from selenium.webdriver.firefox.service import Service
from selenium.webdriver.common.by import By
AXE=open("/tmp/axe/node_modules/axe-core/axe.min.js").read()
o=Options(); o.add_argument("-headless"); o.binary_location="/tmp/mamba/envs/ff/bin/firefox"
d=webdriver.Firefox(options=o, service=Service("/tmp/mamba/envs/ff/bin/geckodriver")); d.set_window_size(1280,900)
BASE="http://localhost:4173"
def audit(label):
    d.execute_script(AXE)
    r=d.execute_async_script("const cb=arguments[arguments.length-1]; axe.run(document,{runOnly:['wcag2a','wcag2aa','wcag21a','wcag21aa']}).then(r=>cb(r.violations.map(v=>({id:v.id,impact:v.impact,n:v.nodes.length,sample:v.nodes[0].target.join(' '),msg:(v.nodes[0].any[0]||v.nodes[0].all[0]||v.nodes[0].none[0]||{}).message}))))")
    print(f"[{label}] theme={d.execute_script('return document.documentElement.dataset.theme')} {len(r)} violation types")
    for v in r: print("   ",v["impact"],v["id"],"x"+str(v["n"]),v["sample"][:60],"|",(v["msg"] or "")[:110])
    return len(r)
total=0
for theme in ("light","dark"):
    d.get(BASE+"/login"); d.execute_script(f"localStorage.setItem('tm-theme','{theme}')"); d.get(BASE+"/login"); time.sleep(1)
    d.get(BASE+"/"); time.sleep(3.5); total+=audit(f"{theme} / (landing)")
    d.execute_script("window.scrollTo({top:document.body.scrollHeight,behavior:'instant'})"); time.sleep(1.2); total+=audit(f"{theme} / (landing, scrolled to end)")
    d.get(BASE+"/login"); time.sleep(2.5)
    total+=audit(f"{theme} /login")
    d.find_element(By.ID,"email").send_keys("demo@taskmate.dev"); d.find_element(By.ID,"password").send_keys("Demo1234")
    d.find_element(By.XPATH,"//button[text()='Sign in']").click(); time.sleep(2)
    d.execute_script("const t=localStorage.getItem('tm-token');fetch('/api/users/me',{method:'PATCH',headers:{'Content-Type':'application/json',Authorization:'Bearer '+t},body:JSON.stringify({theme:arguments[0]})})",theme); time.sleep(1)
    print("   data-theme =", d.execute_script("return document.documentElement.dataset.theme"))
    for p in ["/dashboard","/tasks","/board","/calendar","/analytics","/activity","/settings"]:
        d.get(BASE+p); time.sleep(2); total+=audit(f"{theme} {p}")
    d.find_element(By.XPATH,"//button[contains(.,'New task')]").click(); time.sleep(.6); total+=audit(f"{theme} task modal")
    d.execute_script("localStorage.removeItem('tm-token')")
d.quit(); print("TOTAL violation types:",total)
