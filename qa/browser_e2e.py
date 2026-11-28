import time, json, sys, urllib.request
from selenium import webdriver
from selenium.webdriver.firefox.options import Options
from selenium.webdriver.firefox.service import Service
from selenium.webdriver.common.by import By
from selenium.webdriver.common.keys import Keys
from selenium.webdriver.support.ui import WebDriverWait
from selenium.webdriver.support import expected_conditions as EC

BASE="http://localhost:4173"; API="http://localhost:5000/api"
o=Options(); o.add_argument("-headless"); o.binary_location="/tmp/mamba/envs/ff/bin/firefox"
d=webdriver.Firefox(options=o, service=Service("/tmp/mamba/envs/ff/bin/geckodriver"))
w=WebDriverWait(d,15); results=[]
def check(name, ok, extra=""):
    results.append((name,ok)); print(("PASS " if ok else "FAIL ")+name+(" - "+str(extra) if extra else ""))
def shot(n): d.save_screenshot(f"/tmp/shots/{n}.png")
def css(s): return w.until(EC.visibility_of_element_located((By.CSS_SELECTOR,s)))
def api(path, token, method="GET", body=None):
    r=urllib.request.Request(API+path, method=method, headers={"Authorization":"Bearer "+token,"Content-Type":"application/json"}, data=json.dumps(body).encode() if body else None)
    return json.load(urllib.request.urlopen(r))
errors=[]
try:
    d.set_window_size(1280,900)
    d.get(BASE+"/"); w.until(EC.visibility_of_element_located((By.CSS_SELECTOR,"h1")))
    check("landing page renders for visitors at /", "in order" in d.find_element(By.CSS_SELECTOR,"h1").text, d.find_element(By.CSS_SELECTOR,"h1").text.replace("\n"," "))
    d.find_element(By.XPATH,"//main//a[contains(.,'Get started')]").click(); w.until(EC.url_contains("/register"))
    check("landing 'Get started' leads to /register", True)
    d.get(BASE+"/tasks")                       # protected route while logged out
    w.until(EC.url_contains("/login")); check("protected route redirects to /login when signed out", True)
    shot("01-login")
    css("#email").send_keys("demo@taskmate.dev"); css("#password").send_keys("wrongpass1"); d.find_element(By.XPATH,"//button[text()='Sign in']").click()
    w.until(EC.visibility_of_element_located((By.XPATH,"//*[contains(text(),'Incorrect email or password')]"))); check("wrong password shows server error", True)
    css("#password").clear(); css("#password").send_keys("Demo1234"); d.find_element(By.XPATH,"//button[text()='Sign in']").click()
    w.until(EC.url_contains("/tasks")); check("login returns to the originally requested page (/tasks)", True)
    token=d.execute_script("return localStorage.getItem('tm-token')"); check("JWT stored", bool(token))

    # Dashboard
    d.get(BASE+"/dashboard"); css("h1"); time.sleep(1.2)
    h1=d.find_element(By.CSS_SELECTOR,"h1").text; check("dashboard greeting", h1.startswith("Good") and "Demo" in h1, h1)
    txt=d.find_element(By.TAG_NAME,"main").text
    summ=api("/analytics/summary?tz=UTC",token)["data"]["totals"]
    check("dashboard total matches API", str(summ["total"]) in txt, summ)
    shot("02-dashboard")

    d.get(BASE+"/activity"); css("h1"); time.sleep(1.2)
    n_act=len(d.find_elements(By.CSS_SELECTOR,"main ol li")); check("activity history lists real events", n_act>0, n_act)
    d.get(BASE+"/dashboard"); css("h1"); time.sleep(.8)
    # Create task via modal
    d.find_element(By.XPATH,"//aside//button[contains(.,'New task')]").click()
    css("#t-title").send_keys("Selenium created task")
    d.find_element(By.ID,"t-tags").send_keys("e2e"+Keys.ENTER)
    d.find_element(By.XPATH,"//button[text()='Create task']").click()
    w.until(EC.invisibility_of_element_located((By.ID,"t-title")))
    mine=[t for t in api("/tasks?q=Selenium",token)["data"]]
    check("task created through UI is in the database", len(mine)==1 and mine[0]["tags"]==["e2e"], mine[0]["title"] if mine else "")
    tid=mine[0]["id"]

    # Tasks page: search, filter, complete
    d.get(BASE+"/tasks"); css("#search").send_keys("Selenium"); time.sleep(1.2)
    rows=d.find_elements(By.CSS_SELECTOR,"main ul > li"); check("search narrows list to 1 row", len(rows)==1, len(rows))
    d.find_element(By.CSS_SELECTOR,"main [role=checkbox]").click(); time.sleep(0.8)
    check("checkbox completes task in DB", api("/tasks/"+tid,token)["data"]["status"]=="completed")
    d.find_element(By.CSS_SELECTOR,"main [role=checkbox]").click(); time.sleep(0.8)
    check("checkbox reopens task in DB", api("/tasks/"+tid,token)["data"]["status"]=="todo")
    d.get(BASE+"/tasks?due=overdue"); css("main ul"); time.sleep(0.8)
    n=len(d.find_elements(By.CSS_SELECTOR,"main ul > li")); check("overdue deadline filter via URL", n==api("/analytics/summary?tz=UTC",token)["data"]["totals"]["overdue"], n)
    shot("03-tasks")

    # Board drag and drop with a real DataTransfer, then verify persistence
    d.get(BASE+"/board"); css("section[aria-label^='To Do']"); time.sleep(1)
    d.execute_script("""
      const card=[...document.querySelectorAll('li[draggable]')].find(l=>l.textContent.includes('Selenium created task'));
      const col=document.querySelector("section[aria-label^='In Progress']");
      const dt=new DataTransfer();
      card.dispatchEvent(new DragEvent('dragstart',{bubbles:true,dataTransfer:dt}));
      col.dispatchEvent(new DragEvent('dragover',{bubbles:true,cancelable:true,dataTransfer:dt}));
      col.dispatchEvent(new DragEvent('drop',{bubbles:true,cancelable:true,dataTransfer:dt}));
    """); time.sleep(1.2)
    check("drag-and-drop persisted to MongoDB", api("/tasks/"+tid,token)["data"]["status"]=="in_progress")
    inprog=d.find_element(By.CSS_SELECTOR,"section[aria-label^='In Progress']").text
    check("card visible in the new column", "Selenium created task" in inprog)
    # keyboard/touch-friendly 'Move to' menu
    btn=d.find_element(By.CSS_SELECTOR,'button[aria-label=\'Move "Selenium created task"\']'); btn.click()
    d.find_element(By.XPATH,"//button[@role='menuitem' and contains(.,'Move to Completed')]").click(); time.sleep(1)
    check("'Move to' menu persists", api("/tasks/"+tid,token)["data"]["status"]=="completed")
    shot("04-board")

    # Edit + delete with confirmation
    d.get(BASE+"/tasks?q=Selenium"); css("main ul"); time.sleep(0.8)
    d.find_element(By.CSS_SELECTOR,"main li button.flex-1").click()
    t=css("#t-title"); t.clear(); t.send_keys("Selenium renamed"); d.find_element(By.XPATH,"//button[text()='Save changes']").click(); time.sleep(1)
    check("edit saves", api("/tasks/"+tid,token)["data"]["title"]=="Selenium renamed")
    d.find_element(By.CSS_SELECTOR,"main li button[aria-label^='Actions']").click()
    d.find_element(By.XPATH,"//button[@role='menuitem' and text()='Delete']").click()
    d.find_element(By.XPATH,"//button[text()='Cancel']").click(); time.sleep(.3)
    check("cancel keeps task", api("/tasks/"+tid,token)["data"]["title"]=="Selenium renamed")
    d.find_element(By.CSS_SELECTOR,"main li button[aria-label^='Actions']").click()
    d.find_element(By.XPATH,"//button[@role='menuitem' and text()='Delete']").click()
    d.find_element(By.XPATH,"//div[@role='dialog']//button[text()='Delete']").click(); time.sleep(1)
    try: api("/tasks/"+tid,token); gone=False
    except Exception: gone=True
    check("confirmed delete removes task", gone)

    # Calendar
    d.get(BASE+"/calendar"); css("h2[aria-live]"); time.sleep(1)
    cells=d.find_elements(By.CSS_SELECTOR,"main button[aria-pressed]"); check("calendar month grid renders 28-42 days", 28<=len(cells)<=42, len(cells))
    shot("05-calendar-month")
    d.find_element(By.XPATH,"//button[@role='radio' and text()='Week']").click(); time.sleep(.6)
    check("week view shows 7 days", len(d.find_elements(By.CSS_SELECTOR,"main button[aria-pressed]"))==7); shot("06-calendar-week")
    d.find_element(By.XPATH,"//button[@aria-label='Next week']").click(); d.find_element(By.XPATH,"//button[text()='Today']").click()

    # Analytics
    d.get(BASE+"/analytics"); css("h1"); time.sleep(2); 
    check("analytics chart rendered (svg)", len(d.find_elements(By.CSS_SELECTOR,".recharts-wrapper svg"))>0)
    d.find_element(By.XPATH,"//button[@role='radio' and text()='30 days']").click(); time.sleep(1.2)
    check("trend range switch works", "30 days" in d.find_element(By.TAG_NAME,"main").text)
    shot("07-analytics")

    # Settings + theme
    d.get(BASE+"/settings"); css("#p-name"); 
    d.find_element(By.XPATH,"//button[@role='radio' and text()='Dark']").click(); time.sleep(1)
    check("dark theme applied", d.execute_script("return document.documentElement.dataset.theme")=="dark")
    check("theme saved to account", api("/auth/me",token)["data"]["user"]["preferences"]["theme"]=="dark")
    shot("08-settings-dark")
    d.get(BASE+"/"); time.sleep(1.5); shot("09-dashboard-dark")
    d.get(BASE+"/settings"); css("#p-name"); d.find_element(By.XPATH,"//button[@role='radio' and text()='Light']").click(); time.sleep(.8)
    # password validation
    css("#pw-cur").send_keys("Demo1234"); css("#pw-new").send_keys("short"); css("#pw-conf").send_keys("short")
    d.find_element(By.XPATH,"//button[text()='Update password']").click()
    check("password form validates", "Use at least 8 characters" in d.find_element(By.TAG_NAME,"main").text)

    # Responsive
    for (wd,ht,name) in [(390,844,"mobile"),(820,1100,"tablet")]:
        d.set_window_size(wd,ht)
        for path,nm in [("/dashboard","dashboard"),("/tasks","tasks"),("/board","board"),("/calendar","calendar")]:
            d.get(BASE+path); css("h1"); time.sleep(1.2)
            sw=d.execute_script("return document.documentElement.scrollWidth"); iw=d.execute_script("return window.innerWidth")
            check(f"no horizontal overflow {name} {nm}", sw<=iw+1, f"{sw}/{iw}")
            shot(f"{name}-{nm}")
    d.set_window_size(390,844); d.get(BASE+"/dashboard"); css("h1")
    d.find_element(By.CSS_SELECTOR,"button[aria-label='Open menu']").click(); time.sleep(.5); shot("mobile-menu")
    d.find_element(By.XPATH,"//div[@role='dialog']//a[contains(.,'Board')]").click(); w.until(EC.url_contains("/board")); check("mobile drawer navigates", True)

    # Logout
    d.set_window_size(1280,900); d.get(BASE+"/dashboard"); css("h1")
    d.find_element(By.CSS_SELECTOR,"aside button[aria-label='Sign out']").click(); w.until(EC.url_contains("/login"))
    check("logout clears token and returns to /login", d.execute_script("return localStorage.getItem('tm-token')") is None)
    d.get(BASE+"/register"); css("#name").send_keys("E2E User"); css("#email").send_keys(f"e2e{int(time.time())}@example.com"); css("#password").send_keys("Passw0rd!x")
    d.find_element(By.XPATH,"//button[text()='Create account']").click(); w.until(EC.url_contains("/dashboard")); time.sleep(1)
    check("registration signs in and shows the empty dashboard", "Nothing here yet" in d.find_element(By.TAG_NAME,"main").text); shot("10-empty-dashboard")
finally:
    logs=[l for l in d.get_log("browser")] if hasattr(d,"get_log") else []
    d.quit()
    f=[n for n,ok in results if not ok]
    print(f"\n{len(results)-len(f)}/{len(results)} browser checks passed"); 
    if f: print("FAILED:",f); sys.exit(1)
