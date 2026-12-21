# Solar System Sizing, Hardware & Cost Calculator — Technical Specification

## 1. Overview & Purpose

This document defines the exact user inputs, mathematical formulas, hardware/protection lookup tables, and cost estimation logic required to build a **Solar Sizing & Installation Cost Calculator**. Given a user's household appliances, usage hours, location sunlight (Peak Sun Hours), and cable distances, the application computes:

1. Total Daily Energy ($\text{kWh}$), Nighttime Energy ($\text{kWh}$), and Peak Simultaneous Load ($\text{W}$).

2. Recommended **Hybrid Inverter Size (**$\text{kW}$**)** and **System Voltage (**$\text{V}$**)**.

3. Required **Solar Array Size (**$\text{kW}$**)**, **Panel Count**, and **Series/Parallel String Configuration**.

4. Required $\text{LiFePO}_4$ **Battery Capacity (**$\text{kWh}$**)**.

5. Exact **DC/AC Breaker Ratings**, **Surge Protection (SPD)**, and **Copper Cable Thickness (**$\text{mm}^2$**)**.

6. Itemized **Bill of Materials (BOM)** and **Estimated Installed Cost Range** (in GHS $\text{₵}$ with optional USD $\text{\$}$ conversion).

## 2. Constants & Engineering Assumptions

Store these as configurable global constants in the application state/settings:

| Constant Name | Symbol | Default Value | Description | 
| ----- | ----- | ----- | ----- | 
| **Standard Panel Wattage** | $P_{\text{panel}}$ | `580` $\text{W}$ | Standard Tier-1 N-type monocrystalline module | 
| **Panel Open-Circuit Voltage** | $V_{\text{oc}}$ | `51.5` $\text{V}$ | Used to validate string voltage limits | 
| **Panel Short-Circuit Current** | $I_{\text{sc}}$ | `14.3` $\text{A}$ | Used to validate PV breaker current limits | 
| **System Loss / Derate Factor** | $\eta_{\text{sys}}$ | `0.80` | Accounts for heat, dust, wiring, and mismatch losses | 
| **Battery Depth of Discharge** | $\text{DoD}$ | `0.80` | Safe usable capacity for $\text{LiFePO}_4$ batteries | 
| **Inverter Efficiency** | $\eta_{\text{inv}}$ | `0.90` | DC-to-AC conversion efficiency | 
| **Inverter Surge Safety Buffer** | $S_{\text{inv}}$ | `1.25` | 25% headroom above simultaneous peak watts | 
| **Battery Module Increment** | $B_{\text{unit}}$ | `5.0` $\text{kWh}$ | Standard 48V 100Ah ($\approx 4.8\text{–}5.12\text{ kWh}$) rack/wall pack | 
| **USD to GHS Exchange Rate** | $FX_{\text{GHS}}$ | `15.50` | Configurable exchange rate for currency toggle | 

## 3. User Inputs

### 3.1 Appliance Load Table (Pre-populated + Custom Row Option)

Users select `Quantity`, `Daytime Hours` ($H_{\text{day}}$), `Nighttime Hours` ($H_{\text{night}}$), and toggle `Runs Simultaneously` (`true`/`false`, default `true`).

| Appliance Name | Running Watts ($W_{\text{run}}$) | Startup Surge Addition ($W_{\text{surge}}$) | Load Type | Default Qty | Default Day Hrs | Default Night Hrs | 
| ----- | ----- | ----- | ----- | ----- | ----- | ----- | 
| LED Light Bulbs | 10 | 0 | Resistive | 8 | 1 | 5 | 
| Ceiling / Standing Fan | 75 | 0 | Inductive | 3 | 4 | 8 | 
| LED TV (43"–55") | 120 | 0 | Electronic | 1 | 2 | 4 | 
| Wi-Fi Router & Laptops | 100 | 0 | Electronic | 1 | 6 | 4 | 
| Fridge / Chest Freezer | 150 | 300 | Inductive | 1 | 8 | 8 | 
| Inverter AC (1.5 HP) | 1,100 | 400 | Inductive | 0 | 2 | 4 | 
| Water Pump (1 HP) | 750 | 1,050 | Inductive | 0 | 1 | 0 | 
| Washing Machine | 500 | 300 | Inductive | 0 | 1 | 0 | 
| Microwave / Kettle | 1,200 | 0 | Resistive | 0 | 0.5 | 0 | 

### 3.2 Location & Cable Run Inputs

* **Region / Peak Sun Hours (**$\text{PSH}$**):**

  * Greater Accra / Coastal Belt: `4.8` $\text{PSH}$

  * Ashanti / Eastern / Forest Belt: `4.6` $\text{PSH}$

  * Northern / Savannah Belt: `5.5` $\text{PSH}$

  * *Default / Custom:* `5.0` $\text{PSH}$

* **Cable Distance Preset:**

  * **Short Run:** PV = `15m` (one-way), Battery = `2m`, AC = `10m`

  * **Medium Run (Default):** PV = `25m` (one-way), Battery = `2m`, AC = `15m`

  * **Long Run:** PV = `40m` (one-way), Battery = `3m`, AC = `25m`

## 4. Step-by-Step Calculation Engine

### Step 1: Energy & Peak Load Aggregation

For each appliance $i$ with $\text{Qty}_i > 0$:

1. **Total Hours per Day:**
   

   $$
   H_{\text{total}, i} = H_{\text{day}, i} + H_{\text{night}, i}
   $$

2. **Total Daily Energy (**$\text{kWh}$**):**
   

   $$
   E_{\text{daily}} = \sum_{i} \frac{W_{\text{run}, i} \times \text{Qty}_i \times H_{\text{total}, i}}{1,000}
   $$

3. **Nighttime Energy (**$\text{kWh}$**):**
   

   $$
   E_{\text{night}} = \sum_{i} \frac{W_{\text{run}, i} \times \text{Qty}_i \times H_{\text{night}, i}}{1,000}
   $$

4. **Peak Simultaneous Load (**$\text{W}$**):**
   Sum running watts of all appliances marked `Runs Simultaneously = true`, plus the **single largest** startup surge addition among active appliances:
   

   $$
   W_{\text{peak}} = \left(\sum_{i \in \text{simultaneous}} W_{\text{run}, i} \times \text{Qty}_i\right) + \max_{i \in \text{active}}\left(W_{\text{surge}, i}\right)
   $$

### Step 2: Inverter Sizing ($\text{kW}$) & System Voltage

1. **Raw Minimum Inverter Size (**$\text{kW}$**):**
   

   $$
   \text{Inv}_{\text{raw}} = \frac{W_{\text{peak}} \times S_{\text{inv}}}{1,000}
   $$

2. **Commercial Tier Snapping:**
   Select the smallest standard hybrid inverter tier $\text{Inv}_{\text{tier}} \ge \text{Inv}_{\text{raw}}$ from:
   `[1.5, 3.0, 5.0, 6.0, 8.0, 10.0, 12.0, 15.0]` $\text{kW}$.

3. **System DC Bus Voltage:**

   * If $\text{Inv}_{\text{tier}} \le 3.0\text{ kW} \implies V_{\text{sys}} = 24\text{V}$

   * If $\text{Inv}_{\text{tier}} \ge 5.0\text{ kW} \implies V_{\text{sys}} = 48\text{V}$

### Step 3: Solar Array Sizing ($\text{kW}$) & String Layout

1. **Required Array Capacity (**$\text{kW}$**):**
   

   $$
   \text{Array}_{\text{req}} = \frac{E_{\text{daily}}}{\text{PSH} \times \eta_{\text{sys}}}
   $$

2. **Number of Panels:**
   

   $$
   N_{\text{panels}} = \max\left(2, \left\lceil \frac{\text{Array}_{\text{req}} \times 1,000}{P_{\text{panel}}} \right\rceil\right)
   $$

3. **Actual Installed Array (**$\text{kW}$**):**
   

   $$
   \text{Array}_{\text{actual}} = \frac{N_{\text{panels}} \times P_{\text{panel}}}{1,000}
   $$

4. **String Configuration Rule (High-Voltage MPPT up to 500V DC):**

   * If $N_{\text{panels}} \le 8$: **1 Series String** of $N_{\text{panels}}$ on `MPPT 1`.

   * If $9 \le N_{\text{panels}} \le 16$: **2 Series Strings** (split evenly, e.g., $\lceil N/2 \rceil$ on `MPPT 1` and $\lfloor N/2 \rfloor$ on `MPPT 2`).

   * If $N_{\text{panels}} > 16$: Split across **2 MPPTs** with 2 parallel strings per MPPT (max 8 panels per series string so $8 \times 51.5\text{V} \times 1.15 = 473.8\text{V} < 500\text{V}$).

### Step 4: Battery Bank Sizing ($\text{kWh}$)

1. **Raw Required Storage (**$\text{kWh}$**):**
   

   $$
   \text{Bat}_{\text{raw}} = \frac{E_{\text{night}}}{\text{DoD} \times \eta_{\text{inv}}}
   $$

2. **Commercial Battery Module Snapping:**

   * If $V_{\text{sys}} = 24\text{V}$: Snap up to nearest `2.5 kWh` increment ($\text{Bat}_{\text{actual}} = \lceil \text{Bat}_{\text{raw}} / 2.5 \rceil \times 2.5$).

   * If $V_{\text{sys}} = 48\text{V}$: Snap up to nearest `5.0 kWh` increment ($\text{Bat}_{\text{actual}} = \max(5.0, \lceil \text{Bat}_{\text{raw}} / 5.0 \rceil \times 5.0)$).

   * **Number of 5kWh Battery Packs:** $N_{\text{bat}} = \text{Bat}_{\text{actual}} / 5.0$ (for 48V systems).

## 5. Protection & Cable Sizing Lookup Table

Map the selected $\text{Inv}_{\text{tier}}$ directly to the protection gear and copper cable cross-sections below:

| Inverter Tier | System Voltage | PV DC Breaker (per MPPT string) | PV DC SPD | PV Cable Size (2-core +/-) | Battery DC Breaker (MCCB) | Battery Cable Size (Pair) | AC Grid Input Breaker | AC Backup Output Breaker + RCD | AC Cable Size (3-Core) | 
| ----- | ----- | ----- | ----- | ----- | ----- | ----- | ----- | ----- | ----- | 
| **1.5 kW** | 24V | 1x 20A / 500V DC | 500V DC | $4\text{ mm}^2$ | 100A DC | $25\text{ mm}^2$ | 20A AC | 16A AC + 30mA RCD | $4\text{ mm}^2$ | 
| **3.0 kW** | 24V | 1x 25A / 500V DC | 500V DC | $4\text{ mm}^2$ | 150A DC | $35\text{ mm}^2$ | 25A AC | 20A AC + 30mA RCD | $4\text{ mm}^2$ | 
| **5.0 kW** | 48V | 1–2x 25A / 600V DC | 600V DC | $6\text{ mm}^2$ | 160A DC | $35\text{ mm}^2$ | 40A AC | 32A AC + 30mA RCD | $6\text{ mm}^2$ | 
| **6.0 kW** | 48V | 2x 25A / 600V DC | 600V DC | $6\text{ mm}^2$ | 200A DC | $50\text{ mm}^2$ | 40A AC | 32A AC + 30mA RCD | $6\text{ mm}^2$ | 
| **8.0 kW** | 48V | 2x 25A / 600V DC | 600V DC | $6\text{ mm}^2$ | 250A DC | $50\text{ mm}^2$ | 63A AC | 40A AC + 30mA RCD | $10\text{ mm}^2$ | 
| **10.0 kW** | 48V | 2x 32A / 600V DC | 600V DC | $6\text{ mm}^2$ | 250A DC | $70\text{ mm}^2$ | 63A AC | 50A AC + 30mA RCD | $10\text{ mm}^2$ | 
| **12.0 kW** | 48V | 2x 32A / 600V DC | 600V DC | $6\text{ mm}^2$ | 300A DC | $70\text{ mm}^2$ | 63A AC | 63A AC + 30mA RCD | $16\text{ mm}^2$ | 
| **15.0 kW** | 48V | 2x 40A / 600V DC | 600V DC | $6\text{ mm}^2$ | 350A DC | $95\text{ mm}^2$ | 80A AC | 63A AC + 30mA RCD | $16\text{ mm}^2$ | 

### Voltage Drop Override Rule (Long PV Runs)

* If user selects **Long Run (`40m`)** AND $N_{\text{panels}} \le 5$ (low string voltage), automatically upgrade PV Cable Size from $4\text{ mm}^2 \rightarrow 6\text{ mm}^2$, or $6\text{ mm}^2 \rightarrow 10\text{ mm}^2$ to keep DC voltage drop under $2\%$.

## 6. Cost Estimation Table & Formula (Ghana Market Benchmarks)

All base prices are stored in **Ghana Cedis (**$\text{GHS / ₵}$**)** and should be editable in an admin/settings panel.

### 6.1 Unit Price Lookup Table

| Line Item | Unit | Base Price (GHS ₵) | Pricing Rule / Notes | 
| ----- | ----- | ----- | ----- | 
| **580W Tier-1 Solar Panel** | Per Panel | `1,350` | Multiply by $N_{\text{panels}}$ | 
| **Hybrid Inverter (1.5 kW)** | Per Unit | `4,200` | Tier lookup | 
| **Hybrid Inverter (3.0 kW)** | Per Unit | `5,800` | Tier lookup | 
| **Hybrid Inverter (5.0 kW)** | Per Unit | `8,800` | Tier lookup | 
| **Hybrid Inverter (6.0 kW)** | Per Unit | `10,500` | Tier lookup | 
| **Hybrid Inverter (8.0 kW)** | Per Unit | `15,500` | Tier lookup | 
| **Hybrid Inverter (10.0 kW)** | Per Unit | `18,500` | Tier lookup | 
| **Hybrid Inverter (12.0 kW)** | Per Unit | `22,000` | Tier lookup | 
| **Hybrid Inverter (15.0 kW)** | Per Unit | `26,500` | Tier lookup | 
| $\text{LiFePO}_4$ **Lithium Battery** | Per kWh | `2,300` | Multiply by $\text{Bat}_{\text{actual}}$ (e.g., 5kWh = `₵11,500`) | 
| **Aluminum Mounting Rails & Clamps** | Per Panel | `520` | Multiply by $N_{\text{panels}}$ | 
| **PV Solar Cable (**$4\text{mm}^2$ **/** $6\text{mm}^2$**)** | Per Meter (Pair) | `22` / `30` | Multiply by `PV_Distance × Number_of_Strings` | 
| **Battery Cable (**$25\text{–}95\text{mm}^2$**)** | Per Meter (Pair) | `140` – `380` | Multiply by `Battery_Distance` (default `2m`) | 
| **AC 3-Core Cable (**$4\text{–}16\text{mm}^2$**)** | Per Meter | `35` – `110` | Multiply by `AC_Distance × 2` (Grid In + Load Out) | 
| **Protection Bundle (Breakers, SPDs, DBs, Changeover, Earth Rod)** | Flat Kit | `2,400` – `5,200` | Scales by Inverter Tier (`2,400` for $\le 3\text{kW}$; `3,400` for $5\text{–}6\text{kW}$; `4,500` for $8\text{–}12\text{kW}$; `5,200` for $15\text{kW}$) | 

### 6.2 Total Installed Cost & Range Calculation

1. **Equipment Subtotal (**$C_{\text{equip}}$**):**
   

   $$
   C_{\text{equip}} = C_{\text{panels}} + C_{\text{inverter}} + C_{\text{battery}} + C_{\text{mounting}} + C_{\text{cables}} + C_{\text{protection}}
   $$

2. **Installation Workmanship, Logistics & Commissioning (**$C_{\text{labor}}$**):**
   

   $$
   C_{\text{labor}} = \max\left(3,000,\; C_{\text{equip}} \times 0.14\right)
   $$

3. **Total Estimated Installed Cost (**$C_{\text{total}}$**):**
   

   $$
   C_{\text{total}} = C_{\text{equip}} + C_{\text{labor}}
   $$

4. **Display Price Range (to account for brand tier & roof complexity):**

   * **Low Estimate:** $C_{\text{total}} \times 0.92$

   * **High Estimate:** $C_{\text{total}} \times 1.08$

### 6.3 Estimated Monthly Savings & Payback Period

* **Estimated Monthly Solar Energy Generated (**$\text{kWh/month}$**):**
  

  $$
  E_{\text{monthly}} = \text{Array}_{\text{actual}} \times \text{PSH} \times \eta_{\text{sys}} \times 30
  $$

* **Estimated Monthly Bill Savings (**$\text{GHS}$**)** (using residential/commercial blended tariff $\approx \text{₵}2.40/\text{kWh}$):
  

  $$
  \text{Savings}_{\text{monthly}} = \min(E_{\text{daily}} \times 30,\; E_{\text{monthly}}) \times 2.40
  $$

* **Estimated Payback Period (**$\text{Years}$**):**
  

  $$
  \text{Payback}_{\text{years}} = \frac{C_{\text{total}}}{\text{Savings}_{\text{monthly}} \times 12}
  $$

## 7. Prompt Instructions for AI App Generation

*If feeding this `.md` file into an AI coding assistant (e.g., to build a React, Next.js, or HTML/JS web app), include this instruction:*

> "Using the exact formulas, constants, lookup tables, and Ghana Cedi ($\text{₵}$) pricing rules in `solar_calculator_spec.md`, build a responsive, single-page interactive Solar Sizing & Cost Calculator. Include an appliance builder (with day/night hours), location PSH selector, cable run selector, a printable/exportable Bill of Materials (BOM) table showing exact breaker and cable sizes, a GHS/USD currency toggle, and an editable settings modal for unit prices."