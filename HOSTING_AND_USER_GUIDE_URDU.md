# Pharmigo Smart Pharmacy ERP — Hosting & User Guide (اردو / Hinglish)

**Pharmigo** ab mukammal tor par **Cloud-Ready, Web-Enabled, aur Electron Desktop Portable** ban chuka hai. Is guide mein software ko chalane, mobile par access karne, domain/hosting par upload karne, aur tamam naye features ko istemal karne ki mukammal tafseel di gayi hai.

---

## 🚀 1. Software Ko Computer Par Chalane Ke Tareeqay

Aapke project folder `C:\Users\yaseen\.gemini\antigravity\scratch\pharmigo_cloud_web` mein 3 aasan 1-click batch files mojood hain:

### Tareeqa A: Web Server Chalana (Recommended for Mobile & PC)
1. `run_web.bat` par double click karein.
2. Browser khud-ba-khud `http://localhost:5173` par khul jayega.
3. Ab aap computer ke browser mein fast billing shuru kar sakte hain.

### Tareeqa B: Standalone Desktop Window (Electron App)
1. `run_desktop.bat` par double click karein.
2. Native desktop window frameless luxury modern design ke sath open ho jayegi jahan se direct silent print aur native shortcuts kaam karenge.

### Tareeqa C: Direct Portable `.exe` Chalana
1. `release/win-unpacked/` folder ke andar `Pharmigo Smart Pharmacy.exe` mojood hai.
2. Is `.exe` ko aap baghair kisi Python ya Node.js ke direct kisi bhi Windows 10/11 PC par USB se chala sakte hain!

---

## 📱 2. Mobile / Tablet Par Without Hosting Chalana (Same Wi-Fi)

Agar aapke counter par ya pharmacy mein Wi-Fi router laga hua hai, to aap dukan ke kisi bhi mobile ya tablet par software chala sakte hain:

1. Computer par `run_web.bat` chalayein.
2. Computer ka local IP address check karein (CMD mein `ipconfig` likhein, e.g. `192.168.1.15`).
3. Apne mobile ke Chrome ya Safari browser mein type karein:
   ```
   http://192.168.1.15:5173
   ```
4. Mobile browser ke menu mein ja kar **"Add to Home Screen"** par click karein.
5. Mobile ki screen par **Pharmigo** ka app icon ban jayega aur yeh bilkul native mobile app ki tarah open hoga!

---

## 🌐 3. Domain & Cloud Hosting Par Upload Karna

Agar aap chahte hain ke software internet par kisi bhi shehar ya mobile se chale:

### Step 1: Production Build
Project folder mein CMD khol kar likhein:
```bash
npm.cmd run build
```
Yeh command `dist/` folder ke andar optimized HTML, CSS aur JavaScript bundles tayyar kar degi.

### Option 1: Free Global Hosting (Netlify / Vercel)
1. [Netlify.com](https://www.netlify.com) par free account banayein.
2. "Sites" mein ja kar `dist` folder ko drag & drop kar dein.
3. Netlify aapko foran ek free live domain de dega (e.g. `pharmigo.netlify.app`), aur aap apna custom domain (e.g. `pharmigo.pk`) bhi connect kar sakte hain!

### Option 2: Apni cPanel Hosting / Shared Server Par Upload Karna
1. `dist` folder ke tamam contents ko select karke `.zip` file banayein.
2. Apne cPanel File Manager mein `public_html` (ya subdomain folder) mein upload karke Extract karein.
3. Bas! Aapki pharmacy ERP live ho gayi.

---

## 🌟 4. Tamam Naye & Advanced Features Ka Istemal

### 1. ⚡ FEFO (First Expire First Out) Batch Algorithm
- Jab aap koi bhi medicine search karke billing cart mein add karte hain, software automatically **sab se pehle expire hone wala batch** pehle select karta hai.
- Har batch ke sath color-coded countdown badge nazar aata hai:
  - 🔴 **Expired**: Sale foran block ho jati hai aur warning alarm bajta hai.
  - 🟠 **≤30 Days Left**: Critical warning alert display hota hai.
  - 🟡 **≤90 Days Left**: Warning badge show hota hai.
  - 🟢 **Safe**: Normal safe batch.

### 2. 🛡️ Controlled & Narcotic Drugs Register (DRAP Schedule G)
- Xanax, Lexotanil, Tramadol waghera jaise controlled drugs add karte waqt software mandatory tor par Doctor ka PMDC license number, Patient ka Naam, aur CNIC mangta hai.
- **Narcotic Register Tab** mein Drug Inspector ki inspection ke liye complete legal record tayyar rehta hai jise 1-click se print kiya ja sakta hai.

### 3. 📦 Multi-Basket Hold Cart (`F9`)
- Agar counter par koi gahak dawai le kar wallet bhool jaye ya mazeed dawai lene chala jaye, to cashier **"Hold Cart (F9)"** dabaye ga.
- Cart mehfooz ho jayegi aur agle customer ka bill ban sakega.
- Jab pehla gahak wapis aaye to **"Resume Basket"** par click karke wahi bill 1 second mein wapis laya ja sakta hai!

### 4. 💳 Split Payment (Cash + JazzCash / EasyPaisa / Card)
- Agar gahak aadhe paise cash aur aadhe JazzCash ya Debit Card se dena chahe, to **Split Payment** option chunein.
- Software cash drawer aur digital channel dono ka alag hisab save karega.

### 5. 📲 1-Click WhatsApp Invoicing & Khata Due Reminders
- Bill complete hote hi **"WhatsApp Bill"** dabane par computerized invoice customer ke WhatsApp par direct send ho jati hai.
- Customer Khata (Ledger) tab mein ja kar **"WhatsApp Reminder"** button se baqaya udhar ki polite payment reminder gahak ko 1-click se bheji ja sakti hai.

### 6. 💊 Strip vs Unit Dispensing (Unit Converter)
- Cart mein har item ke samne dropdown se aap:
  - **Pack (Pura Dabba)**
  - **Strip (Patta)**
  - **Tablet (Khuli Goli)**
  select kar sakte hain. Software automatically price aur stock deduct karega.

### 7. 🔊 Barcode Sound FX & Hotkeys
- Barcode scan par real supermarket scanner beep bajti hai.
- Sale complete par cash register chime sound aati hai.
- **F2**: Instant Search Barcode.
- **F4**: Instant Final Checkout.
- **F9**: Hold Current Cart Basket.

### 8. 👁️ Executive Revenue Privacy Mode
- Header mein aakh (`👁️`) button par click karne se screen par mojood tamam sales, cash aur profit ke numbers mask `(••••••)` ho jate hain taake counter ke paas khare afraad figures na dekh sakein.

### 9. 🌐 Tri-Lingual Support (Urdu, Pashto, English)
- Header mein se **اردو**, **پښتو** ya **EN** chunein. Pura layout, direction (RTL/LTR), fonts aur buttons us zaban mein badal jate hain!

### 10. 🧾 80mm Thermal Receipt with Drug Act Form 2-A Compliance
- Standard 80mm thermal receipt printer format jisme store name, Drug Sale License, legal warranty, barcode, aur patient invoice print hoti hai.

---

*Pharmigo Smart Pharmacy ERP — Developed with precision for modern pharmacies.*
