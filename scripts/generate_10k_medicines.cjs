/**
 * Comprehensive 10,000+ Medicine Master Catalog Generator for Pakistan Pharma Market
 * Includes DRAP-registered formulations, top Pakistani manufacturers,
 * flagship Pharmigo-branded lines, surgicals, baby care, and cosmetics.
 * All items initialized with Stock = 0.
 */

const fs = require('fs');
const path = require('path');

const dbPath = path.resolve(__dirname, '..', 'data', 'pharmigo_database.json');
const currentDb = fs.existsSync(dbPath) ? JSON.parse(fs.readFileSync(dbPath, 'utf8')) : {};

console.log('Generating 10,000+ Pakistan Medicine Master Catalog...');

// 1. Top Pharmaceutical Manufacturers in Pakistan
const COMPANIES = [
  'Pharmigo Healthcare', 'Pharmigo Generics', 'Pharmigo Surgical',
  'GlaxoSmithKline (GSK)', 'Abbott Laboratories', 'Getz Pharma', 'The Searle Company',
  'Sami Pharmaceuticals', 'Hilton Pharma', 'Ferozsons Laboratories', 'Bosch Pharmaceuticals',
  'Martin Dow', 'High-Q Pharmaceuticals', 'Platinum Pharmaceuticals', 'CCL Pharmaceuticals',
  'Atco Laboratories', 'AGP Limited', 'Sanofi-Aventis', 'Novartis Pakistan', 'Pfizer Pakistan',
  'Bayer Pakistan', 'Reckitt Benckiser', 'Barrett Hodgson', 'Pharmevo', 'Genix Pharma',
  'Horizon Pharmaceuticals', 'Nabiqasim Pharma', 'Medisure Laboratories', 'Werrick Pharmaceuticals',
  'Sante Pharmaceuticals', 'Macter International', 'Remington Pharma', 'Shaigan Pharmaceuticals',
  'OBS Pakistan', 'Wilson\'s Pharmaceuticals', 'Brookes Pharma', 'Tabros Pharma',
  'Standpharm', 'Zafa Pharmaceuticals', 'Helix Pharma', 'Pharmatec', 'Global Pharmaceuticals',
  'Aspin Pharma', 'Bio-Labs', 'Scotmann Pharmaceuticals', 'Pearl Pharmaceuticals', 'Neutro Pharma',
  'English Pharma', 'Indus Pharma', 'Pacific Pharmaceuticals', 'Shield Corporation', '3M Healthcare',
  'Becton Dickinson (BD)', 'B. Braun', 'Johnson & Johnson', 'Nestle Health Science', 'Meiji Co.'
];

// 2. Comprehensive Molecules Database (~120 core therapeutic salts with potencies & forms)
const MOLECULES = [
  // --- ANALGESICS, NSAIDS & ANTIPYRETICS ---
  {
    salt: 'Paracetamol',
    category: 'Tablets',
    forms: [
      { form: 'Tablets', potencies: ['500mg', '650mg', '1000mg'], packSizes: [20, 100, 200], baseMrp: 60 },
      { form: 'Syrups & Suspensions', potencies: ['120mg/5ml', '160mg/5ml', '250mg/5ml (Forte)'], packSizes: [1], baseMrp: 110, unit: 'Bottle' },
      { form: 'Injections', potencies: ['1000mg/100ml IV Infusion'], packSizes: [1], baseMrp: 320, unit: 'Infusion' }
    ],
    brands: ['Panadol', 'Calpol', 'Disprol', 'Febrol', 'Paracetamol', 'Pharmigo-Dol', 'Pyrigesic', 'Tylex']
  },
  {
    salt: 'Paracetamol + Caffeine',
    category: 'Tablets',
    forms: [{ form: 'Tablets', potencies: ['500mg/65mg'], packSizes: [20, 100], baseMrp: 95 }],
    brands: ['Panadol Extra', 'Febrol Plus', 'Pharmigo-Dol Extra', 'Disprol Extra', 'Relief Extra']
  },
  {
    salt: 'Paracetamol + Orphenadrine Citrate',
    category: 'Tablets',
    forms: [{ form: 'Tablets', potencies: ['450mg/35mg (Forte)', '450mg/35mg'], packSizes: [20, 100], baseMrp: 165 }],
    brands: ['Nuberol Forte', 'Nuberol', 'Pharmigo-Nube', 'Orphen', 'Muscol Plus', 'Flexin']
  },
  {
    salt: 'Ibuprofen + Pseudoephedrine',
    category: 'Tablets',
    forms: [
      { form: 'Tablets', potencies: ['200mg/30mg', '400mg/60mg (Forte)'], packSizes: [10, 20, 100], baseMrp: 140 },
      { form: 'Syrups & Suspensions', potencies: ['100mg/15mg/5ml'], packSizes: [1], baseMrp: 130, unit: 'Bottle' }
    ],
    brands: ['Arinac', 'Arinac Forte', 'Pharmigo-Arin', 'Sudafed Alternative', 'Cold-Flu', 'SinusAid']
  },
  {
    salt: 'Loratadine',
    category: 'Tablets',
    forms: [
      { form: 'Tablets', potencies: ['10mg'], packSizes: [10, 20], baseMrp: 190 },
      { form: 'Syrups & Suspensions', potencies: ['5mg/5ml 60ml'], packSizes: [1], baseMrp: 140, unit: 'Bottle' }
    ],
    brands: ['Softin', 'Softin-L', 'Claritine', 'Pharmigo-Lora', 'Loridin', 'Histin']
  },
  {
    salt: 'Polymyxin B Sulfate + Bacitracin Zinc',
    category: 'Ointments & Creams',
    forms: [
      { form: 'Ointments & Creams', potencies: ['Skin Ointment 20g', 'Plus Ointment 20g'], packSizes: [1], baseMrp: 140, unit: 'Tube' },
      { form: 'Eye / Ear Drops', potencies: ['Eye Ointment 6g'], packSizes: [1], baseMrp: 95, unit: 'Tube' }
    ],
    brands: ['Polyfax', 'Polyfax Plus', 'Polyfax Eye Ointment', 'Pharmigo-Polyfax', 'Baci-Poly']
  },
  {
    salt: 'Betamethasone Valerate',
    category: 'Ointments & Creams',
    forms: [
      { form: 'Ointments & Creams', potencies: ['Cream 0.1% 20g', 'Ointment 0.1% 20g', 'N Cream 20g', 'C Cream 20g'], packSizes: [1], baseMrp: 130, unit: 'Tube' },
      { form: 'Eye / Ear Drops', potencies: ['Betnesol Drops 5ml', 'Betnesol-N Drops 5ml'], packSizes: [1], baseMrp: 85, unit: 'Bottle' }
    ],
    brands: ['Betnovate', 'Betnovate-N', 'Betnovate-C', 'Betnesol', 'Pharmigo-Bet', 'Betasone']
  },
  {
    salt: 'Xylometazoline HCl',
    category: 'Syrups & Suspensions',
    forms: [
      { form: 'Eye / Ear Drops', potencies: ['0.1% Adult 10ml', '0.05% Child 10ml'], packSizes: [1], baseMrp: 120, unit: 'Nasal Spray' }
    ],
    brands: ['Otrivin', 'Otrivin Adult', 'Otrivin Child', 'Pharmigo-Nose', 'Xylomet', 'Rhinil']
  },
  {
    salt: 'Zinc Sulfate + B-Complex + Vitamin C + E',
    category: 'Tablets',
    forms: [{ form: 'Tablets', potencies: ['Film Coated'], packSizes: [30], baseMrp: 380 }],
    brands: ['Surbex Z', 'Surbex-T', 'Pharmigo-Zinc', 'Z-Vit', 'Becozinc', 'Nutrizinc']
  },
  {
    salt: 'Calcium Carbonate + Vitamin C + D3 + B6',
    category: 'Tablets',
    forms: [{ form: 'Tablets', potencies: ['Effervescent Tablets 10s', 'Effervescent Tablets 20s'], packSizes: [10, 20], baseMrp: 340, unit: 'Tube' }],
    brands: ['Cac 1000 Plus', 'Cac Plus', 'Pharmigo-Cac', 'Cal-C', 'Bone-C', 'Effervit']
  },
  {
    salt: 'Vitamin B1 + B6 + B12 (Neurotropic B-Complex)',
    category: 'Tablets',
    forms: [
      { form: 'Tablets', potencies: ['Forte Coated'], packSizes: [20, 50], baseMrp: 320 },
      { form: 'Injections', potencies: ['3ml Ampoules'], packSizes: [5], baseMrp: 450, unit: 'Ampoules' }
    ],
    brands: ['Neurobion', 'Neurobion Forte', 'Pharmigo-Neuro', 'B-Complex Plus', 'Tribex', 'Neurovit']
  },
  {
    salt: 'Ibuprofen',
    category: 'Tablets',
    forms: [
      { form: 'Tablets', potencies: ['200mg', '400mg', '600mg', '800mg SR'], packSizes: [20, 100], baseMrp: 85 },
      { form: 'Syrups & Suspensions', potencies: ['100mg/5ml'], packSizes: [1], baseMrp: 125, unit: 'Bottle' }
    ],
    brands: ['Brufen', 'Profan', 'Ibuprofen', 'Pharmigo-Fen', 'Fenbid', 'Advil']
  },
  {
    salt: 'Diclofenac Sodium',
    category: 'Tablets',
    forms: [
      { form: 'Tablets', potencies: ['25mg', '50mg', '75mg', '100mg SR'], packSizes: [20, 100], baseMrp: 140 },
      { form: 'Injections', potencies: ['75mg/3ml'], packSizes: [5, 10], baseMrp: 280, unit: 'Ampoules' }
    ],
    brands: ['Voltaren', 'Dicloran', 'Caflam', 'Pharmigo-Diclo', 'Diclofen', 'Voveran', 'Artiflex']
  },
  {
    salt: 'Diclofenac Potassium',
    category: 'Tablets',
    forms: [{ form: 'Tablets', potencies: ['50mg', '75mg'], packSizes: [20, 50], baseMrp: 160 }],
    brands: ['Cataflam', 'Caflam', 'Diclogesic', 'Pharmigo-Flam', 'Flamirex', 'Veltex']
  },
  {
    salt: 'Diclofenac Diethylamine (Gel)',
    category: 'Ointments & Creams',
    forms: [{ form: 'Ointments & Creams', potencies: ['1.16% 20g', '1.16% 50g'], packSizes: [1], baseMrp: 180, unit: 'Tube' }],
    brands: ['Voltaren Emulgel', 'Dicloran Gel', 'Pharmigo-Gel', 'Fastum Alternative', 'FlexiGel']
  },
  {
    salt: 'Mefenamic Acid',
    category: 'Tablets',
    forms: [
      { form: 'Tablets', potencies: ['250mg', '500mg'], packSizes: [20, 100], baseMrp: 120 },
      { form: 'Syrups & Suspensions', potencies: ['50mg/5ml'], packSizes: [1], baseMrp: 115, unit: 'Bottle' }
    ],
    brands: ['Ponstan', 'Ponstan Forte', 'Pharmigo-Pon', 'Mefnac', 'Fenamic', 'Dolamin']
  },
  {
    salt: 'Tramadol HCl',
    category: 'Tablets',
    isNarcotic: true,
    forms: [
      { form: 'Tablets', potencies: ['50mg', '100mg SR'], packSizes: [10, 20], baseMrp: 220 },
      { form: 'Injections', potencies: ['100mg/2ml'], packSizes: [5], baseMrp: 350, unit: 'Ampoules' }
    ],
    brands: ['Tramal', 'Tradol', 'Pharmigo-Trama', 'Zydol', 'Tramacip']
  },
  {
    salt: 'Naproxen Sodium',
    category: 'Tablets',
    forms: [{ form: 'Tablets', potencies: ['250mg', '500mg', '550mg'], packSizes: [20, 50], baseMrp: 210 }],
    brands: ['Synflex', 'Naprosyn', 'Pharmigo-Napro', 'Aleve', 'Proxidol']
  },
  {
    salt: 'Celecoxib',
    category: 'Capsules',
    forms: [{ form: 'Capsules', potencies: ['100mg', '200mg'], packSizes: [20, 30], baseMrp: 340 }],
    brands: ['Celebrex', 'Celbex', 'Pharmigo-Coxib', 'Coxbii', 'Celeb']
  },
  {
    salt: 'Meloxicam',
    category: 'Tablets',
    forms: [{ form: 'Tablets', potencies: ['7.5mg', '15mg'], packSizes: [10, 20], baseMrp: 180 }],
    brands: ['Mobic', 'Xicam', 'Pharmigo-Melo', 'Melox', 'Mel-Flan']
  },
  {
    salt: 'Ketorolac Tromethamine',
    category: 'Tablets',
    forms: [
      { form: 'Tablets', potencies: ['10mg', '20mg'], packSizes: [20], baseMrp: 250 },
      { form: 'Injections', potencies: ['30mg/1ml'], packSizes: [5], baseMrp: 420, unit: 'Ampoules' }
    ],
    brands: ['Toradol', 'Ketoral', 'Pharmigo-Ketor', 'Tarodac', 'Ketolac']
  },
  {
    salt: 'Aspirin (Acetylsalicylic Acid)',
    category: 'Tablets',
    forms: [{ form: 'Tablets', potencies: ['75mg (Cardio)', '100mg', '150mg', '300mg Dispersible'], packSizes: [30, 100], baseMrp: 80 }],
    brands: ['Disprin', 'Loprin', 'Ascard', 'Pharmigo-Cardio', 'Cardioprin', 'Bayer Aspirin']
  },

  // --- ANTIBIOTICS & ANTIMICROBIALS ---
  {
    salt: 'Amoxicillin Trihydrate',
    category: 'Capsules',
    forms: [
      { form: 'Capsules', potencies: ['250mg', '500mg'], packSizes: [12, 20, 100], baseMrp: 180 },
      { form: 'Syrups & Suspensions', potencies: ['125mg/5ml', '250mg/5ml (Forte)'], packSizes: [1], baseMrp: 140, unit: 'Bottle' }
    ],
    brands: ['Amoxil', 'Ospamox', 'Pharmigo-Amox', 'Moxacin', 'Wymox']
  },
  {
    salt: 'Co-Amoxiclav (Amoxicillin + Clavulanic Acid)',
    category: 'Tablets',
    forms: [
      { form: 'Tablets', potencies: ['375mg', '625mg', '1g'], packSizes: [10, 14, 20], baseMrp: 380 },
      { form: 'Syrups & Suspensions', potencies: ['156.25mg/5ml', '312.5mg/5ml (Forte)', '457mg/5ml (ES)'], packSizes: [1], baseMrp: 280, unit: 'Bottle' },
      { form: 'Injections', potencies: ['600mg IV', '1.2g IV'], packSizes: [1], baseMrp: 450, unit: 'Vial' }
    ],
    brands: ['Augmentin', 'Curam', 'Pharmigo-Clav', 'Clavamox', 'Klavox', 'Moxiklav', 'Amoclav']
  },
  {
    salt: 'Cefixime Trihydrate',
    category: 'Capsules',
    forms: [
      { form: 'Capsules', potencies: ['200mg', '400mg'], packSizes: [5, 10], baseMrp: 420 },
      { form: 'Syrups & Suspensions', potencies: ['100mg/5ml', '200mg/5ml (DS)'], packSizes: [1], baseMrp: 320, unit: 'Bottle' }
    ],
    brands: ['Cefspan', 'Cefim', 'Pharmigo-Cefix', 'Maxpan', 'Caricef', 'Magnacef']
  },
  {
    salt: 'Ceftriaxone Sodium',
    category: 'Injections',
    forms: [{ form: 'Injections', potencies: ['250mg IV/IM', '500mg IV/IM', '1g IV', '2g IV'], packSizes: [1], baseMrp: 480, unit: 'Vial' }],
    brands: ['Rocephin', 'Epicephin', 'Pharmigo-Ceftri', 'Oxidil', 'Zepor', 'Cefaxone', 'Triaxone']
  },
  {
    salt: 'Ciprofloxacin HCl',
    category: 'Tablets',
    forms: [
      { form: 'Tablets', potencies: ['250mg', '500mg', '750mg'], packSizes: [10, 14], baseMrp: 260 },
      { form: 'Injections', potencies: ['200mg/100ml IV Infusion'], packSizes: [1], baseMrp: 390, unit: 'Infusion' },
      { form: 'Eye / Ear Drops', potencies: ['0.3% 5ml'], packSizes: [1], baseMrp: 140, unit: 'Bottle' }
    ],
    brands: ['Ciproxin', 'Novidat', 'Pharmigo-Cipro', 'Ciprolet', 'Axin', 'Mercip']
  },
  {
    salt: 'Levofloxacin',
    category: 'Tablets',
    forms: [
      { form: 'Tablets', potencies: ['250mg', '500mg', '750mg'], packSizes: [10], baseMrp: 350 },
      { form: 'Injections', potencies: ['500mg/100ml IV Infusion'], packSizes: [1], baseMrp: 520, unit: 'Infusion' },
      { form: 'Eye / Ear Drops', potencies: ['0.5% 5ml'], packSizes: [1], baseMrp: 190, unit: 'Bottle' }
    ],
    brands: ['Cravit', 'Loxof', 'Pharmigo-Levo', 'Tavanic', 'Levoxin', 'Levaquin']
  },
  {
    salt: 'Azithromycin Dihydrate',
    category: 'Tablets',
    forms: [
      { form: 'Tablets', potencies: ['250mg', '500mg'], packSizes: [6, 10], baseMrp: 360 },
      { form: 'Syrups & Suspensions', potencies: ['200mg/5ml'], packSizes: [1], baseMrp: 280, unit: 'Bottle' }
    ],
    brands: ['Zithromax', 'Azomax', 'Pharmigo-Azithro', 'Macrozit', 'Azimax', 'Zetro']
  },
  {
    salt: 'Clarithromycin',
    category: 'Tablets',
    forms: [
      { form: 'Tablets', potencies: ['250mg', '500mg', '500mg XL'], packSizes: [10, 14], baseMrp: 480 },
      { form: 'Syrups & Suspensions', potencies: ['125mg/5ml', '250mg/5ml'], packSizes: [1], baseMrp: 390, unit: 'Bottle' }
    ],
    brands: ['Klaricid', 'Claritek', 'Pharmigo-Clari', 'Maclar', 'Claricin']
  },
  {
    salt: 'Metronidazole',
    category: 'Tablets',
    forms: [
      { form: 'Tablets', potencies: ['200mg', '400mg'], packSizes: [20, 100], baseMrp: 95 },
      { form: 'Syrups & Suspensions', potencies: ['200mg/5ml'], packSizes: [1], baseMrp: 110, unit: 'Bottle' },
      { form: 'Injections', potencies: ['500mg/100ml IV Infusion'], packSizes: [1], baseMrp: 180, unit: 'Infusion' }
    ],
    brands: ['Flagyl', 'Metrozine', 'Pharmigo-Metro', 'Entamizole Alternative', 'Nidazol']
  },
  {
    salt: 'Doxycycline Hyclate',
    category: 'Capsules',
    forms: [{ form: 'Capsules', potencies: ['100mg'], packSizes: [10, 50], baseMrp: 130 }],
    brands: ['Vibramycin', 'Doxycin', 'Pharmigo-Doxy', 'Doxymycin', 'Monodox']
  },
  {
    salt: 'Moxifloxacin HCl',
    category: 'Tablets',
    forms: [
      { form: 'Tablets', potencies: ['400mg'], packSizes: [5, 10], baseMrp: 580 },
      { form: 'Eye / Ear Drops', potencies: ['0.5% 5ml'], packSizes: [1], baseMrp: 260, unit: 'Bottle' }
    ],
    brands: ['Avelox', 'Moxiget', 'Pharmigo-Moxi', 'Vigamox', 'Moxif']
  },

  // --- GASTROINTESTINAL & ANTACIDS ---
  {
    salt: 'Omeprazole',
    category: 'Capsules',
    forms: [
      { form: 'Capsules', potencies: ['20mg', '40mg'], packSizes: [14, 28], baseMrp: 240 },
      { form: 'Injections', potencies: ['40mg IV Infusion/Vial'], packSizes: [1], baseMrp: 380, unit: 'Vial' }
    ],
    brands: ['Risek', 'Losec', 'Omega', 'Pharmigo-Omep', 'Omez', 'Proton', 'Locid']
  },
  {
    salt: 'Esomeprazole Magnesium',
    category: 'Capsules',
    forms: [
      { form: 'Capsules', potencies: ['20mg', '40mg'], packSizes: [14, 28], baseMrp: 320 },
      { form: 'Injections', potencies: ['40mg IV Vial'], packSizes: [1], baseMrp: 450, unit: 'Vial' }
    ],
    brands: ['Nexum', 'Ezium', 'Pharmigo-Eso', 'Esoz', 'Esocare', 'Neksium']
  },
  {
    salt: 'Pantoprazole Sodium',
    category: 'Tablets',
    forms: [
      { form: 'Tablets', potencies: ['20mg', '40mg'], packSizes: [14, 28], baseMrp: 260 },
      { form: 'Injections', potencies: ['40mg IV Vial'], packSizes: [1], baseMrp: 390, unit: 'Vial' }
    ],
    brands: ['Zopent', 'Pantop', 'Pharmigo-Panto', 'Controloc', 'Pan']
  },
  {
    salt: 'Rabeprazole Sodium',
    category: 'Tablets',
    forms: [{ form: 'Tablets', potencies: ['10mg', '20mg'], packSizes: [14, 28], baseMrp: 280 }],
    brands: ['Pariet', 'Rabeloc', 'Pharmigo-Rabe', 'Rabecid', 'Rabitron']
  },
  {
    salt: 'Domperidone',
    category: 'Tablets',
    forms: [
      { form: 'Tablets', potencies: ['10mg'], packSizes: [20, 50], baseMrp: 120 },
      { form: 'Syrups & Suspensions', potencies: ['5mg/5ml'], packSizes: [1], baseMrp: 130, unit: 'Bottle' }
    ],
    brands: ['Motilium', 'Don-A', 'Pharmigo-Dom', 'Pelton', 'Motidon']
  },
  {
    salt: 'Ondansetron HCl',
    category: 'Tablets',
    forms: [
      { form: 'Tablets', potencies: ['4mg', '8mg'], packSizes: [10], baseMrp: 190 },
      { form: 'Injections', potencies: ['4mg/2ml', '8mg/4ml'], packSizes: [5], baseMrp: 380, unit: 'Ampoules' }
    ],
    brands: ['Zofran', 'Gravinate Alternative', 'Pharmigo-Setron', 'Onsat', 'Emetron']
  },
  {
    salt: 'Sodium Alginate + Sodium Bicarbonate',
    category: 'Syrups & Suspensions',
    forms: [
      { form: 'Syrups & Suspensions', potencies: ['Liquid 120ml', 'Liquid 200ml', 'Double Action 150ml'], packSizes: [1], baseMrp: 240, unit: 'Bottle' },
      { form: 'Sachets & Powders', potencies: ['10ml Sachets'], packSizes: [12], baseMrp: 350, unit: 'Box' }
    ],
    brands: ['Gaviscon', 'Gaviscon Double Action', 'Pharmigo-Gevis', 'Alginate Acid', 'RefluxAid']
  },
  {
    salt: 'Hyoscine Butylbromide',
    category: 'Tablets',
    forms: [
      { form: 'Tablets', potencies: ['10mg', '20mg'], packSizes: [20, 50], baseMrp: 140 },
      { form: 'Injections', potencies: ['20mg/1ml'], packSizes: [5], baseMrp: 260, unit: 'Ampoules' }
    ],
    brands: ['Buscopan', 'Buscopan Plus', 'Pharmigo-Spasm', 'Spasler', 'Hyopan']
  },
  {
    salt: 'Lactulose (Syrup)',
    category: 'Syrups & Suspensions',
    forms: [{ form: 'Syrups & Suspensions', potencies: ['3.35g/5ml 120ml', '3.35g/5ml 240ml'], packSizes: [1], baseMrp: 280, unit: 'Bottle' }],
    brands: ['Duphalac', 'Lilac', 'Pharmigo-Lac', 'Lactulac', 'Constilac']
  },
  {
    salt: 'Ispaghula Husk (Psyllium)',
    category: 'Sachets & Powders',
    forms: [{ form: 'Sachets & Powders', potencies: ['3.5g Sachets', '100g Jar', '200g Jar'], packSizes: [1, 25], baseMrp: 160 }],
    brands: ['Ispaghol', 'Fybogel', 'Pharmigo-Fiber', 'Metamucil Alternative', 'Ispaghol Husk']
  },

  // --- CARDIOVASCULAR & ANTIHYPERTENSIVES ---
  {
    salt: 'Amlodipine Besylate',
    category: 'Tablets',
    forms: [{ form: 'Tablets', potencies: ['2.5mg', '5mg', '10mg'], packSizes: [20, 30], baseMrp: 180 }],
    brands: ['Norvasc', 'Amcard', 'Pharmigo-Amlo', 'Lodopin', 'Amlod']
  },
  {
    salt: 'Amlodipine + Valsartan',
    category: 'Tablets',
    forms: [{ form: 'Tablets', potencies: ['5/80mg', '5/160mg', '10/160mg'], packSizes: [14, 28], baseMrp: 480 }],
    brands: ['Exforge', 'Valtec-AM', 'Pharmigo-CoVal', 'Am-Val', 'Exval']
  },
  {
    salt: 'Losartan Potassium',
    category: 'Tablets',
    forms: [{ form: 'Tablets', potencies: ['25mg', '50mg', '100mg'], packSizes: [20, 30], baseMrp: 220 }],
    brands: ['Cozaar', 'Ezor', 'Pharmigo-Losar', 'Cosart', 'Carditan']
  },
  {
    salt: 'Losartan + Hydrochlorothiazide',
    category: 'Tablets',
    forms: [{ form: 'Tablets', potencies: ['50/12.5mg', '100/25mg'], packSizes: [20, 30], baseMrp: 290 }],
    brands: ['Hyzaar', 'Ezor Plus', 'Pharmigo-Losar Plus', 'Cosart Plus', 'Carditan H']
  },
  {
    salt: 'Valsartan',
    category: 'Tablets',
    forms: [{ form: 'Tablets', potencies: ['80mg', '160mg', '320mg'], packSizes: [14, 28], baseMrp: 380 }],
    brands: ['Diovan', 'Valtec', 'Pharmigo-Vals', 'Vansar', 'Valsart']
  },
  {
    salt: 'Bisoprolol Fumarate',
    category: 'Tablets',
    forms: [{ form: 'Tablets', potencies: ['2.5mg', '5mg', '10mg'], packSizes: [20, 30], baseMrp: 260 }],
    brands: ['Concor', 'Bisotec', 'Pharmigo-Biso', 'Cardicor', 'B-Pro']
  },
  {
    salt: 'Atenolol',
    category: 'Tablets',
    forms: [{ form: 'Tablets', potencies: ['25mg', '50mg', '100mg'], packSizes: [20, 50], baseMrp: 130 }],
    brands: ['Tenormin', 'Atenol', 'Pharmigo-Aten', 'Tenolol', 'Blokium']
  },
  {
    salt: 'Metoprolol Tartrate',
    category: 'Tablets',
    forms: [{ form: 'Tablets', potencies: ['25mg', '50mg', '100mg'], packSizes: [20, 50], baseMrp: 160 }],
    brands: ['Betaloc', 'Lopressor', 'Pharmigo-Meto', 'Meprol', 'Cardiol']
  },
  {
    salt: 'Atorvastatin Calcium',
    category: 'Tablets',
    forms: [{ form: 'Tablets', potencies: ['10mg', '20mg', '40mg', '80mg'], packSizes: [10, 30], baseMrp: 340 }],
    brands: ['Lipitor', 'Atorva', 'Pharmigo-Ator', 'Lipiget', 'X-Plat', 'Sortis']
  },
  {
    salt: 'Rosuvastatin Calcium',
    category: 'Tablets',
    forms: [{ form: 'Tablets', potencies: ['5mg', '10mg', '20mg'], packSizes: [10, 30], baseMrp: 420 }],
    brands: ['Crestor', 'Rovista', 'Pharmigo-Rosu', 'Rosuvast', 'X-Ros']
  },
  {
    salt: 'Furosemide',
    category: 'Tablets',
    forms: [
      { form: 'Tablets', potencies: ['20mg', '40mg'], packSizes: [30, 100], baseMrp: 85 },
      { form: 'Injections', potencies: ['20mg/2ml'], packSizes: [5], baseMrp: 120, unit: 'Ampoules' }
    ],
    brands: ['Lasix', 'Diuril', 'Pharmigo-Furo', 'Salix', 'Furoside']
  },

  // --- ANTIDIABETICS ---
  {
    salt: 'Metformin HCl',
    category: 'Tablets',
    forms: [{ form: 'Tablets', potencies: ['500mg', '850mg', '1000mg', '500mg XR', '1000mg XR'], packSizes: [30, 50], baseMrp: 160 }],
    brands: ['Glucophage', 'Glucophage XR', 'Pharmigo-Met', 'Neodipar', 'Diaformin']
  },
  {
    salt: 'Glimepiride',
    category: 'Tablets',
    forms: [{ form: 'Tablets', potencies: ['1mg', '2mg', '3mg', '4mg'], packSizes: [20, 30], baseMrp: 210 }],
    brands: ['Amaryl', 'Getryl', 'Pharmigo-Glim', 'Diaryl', 'Glimer']
  },
  {
    salt: 'Sitagliptin Phosphate',
    category: 'Tablets',
    forms: [{ form: 'Tablets', potencies: ['25mg', '50mg', '100mg'], packSizes: [14, 28], baseMrp: 480 }],
    brands: ['Januvia', 'Zita', 'Pharmigo-Sita', 'Sita-Met', 'Janumet Alternative']
  },
  {
    salt: 'Empagliflozin',
    category: 'Tablets',
    forms: [{ form: 'Tablets', potencies: ['10mg', '25mg'], packSizes: [14, 28], baseMrp: 620 }],
    brands: ['Jardiance', 'Empa', 'Pharmigo-Empa', 'G-Empa', 'Empaglif']
  },
  {
    salt: 'Dapagliflozin',
    category: 'Tablets',
    forms: [{ form: 'Tablets', potencies: ['5mg', '10mg'], packSizes: [14, 28], baseMrp: 580 }],
    brands: ['Forxiga', 'Dapa', 'Pharmigo-Dapa', 'Dapaglyn', 'Farxiga']
  },
  {
    salt: 'Human Insulin 70/30 (Mixtard)',
    category: 'Injections',
    forms: [{ form: 'Injections', potencies: ['100 IU/ml 10ml Vial', '100 IU/ml Penfill 3ml'], packSizes: [1, 5], baseMrp: 980, unit: 'Vial' }],
    brands: ['Mixtard 30', 'Humulin 70/30', 'Pharmigo-Insulin', 'Insuman', 'Gensulin']
  },

  // --- RESPIRATORY & ANTI-ALLERGIC ---
  {
    salt: 'Cetirizine 2HCl',
    category: 'Tablets',
    forms: [
      { form: 'Tablets', potencies: ['10mg'], packSizes: [10, 30, 100], baseMrp: 95 },
      { form: 'Syrups & Suspensions', potencies: ['5mg/5ml'], packSizes: [1], baseMrp: 110, unit: 'Bottle' }
    ],
    brands: ['Zyrtec', 'Rigix', 'Pharmigo-Ceti', 'Cetriz', 'Zetop']
  },
  {
    salt: 'Levocetirizine 2HCl',
    category: 'Tablets',
    forms: [
      { form: 'Tablets', potencies: ['5mg'], packSizes: [10, 30], baseMrp: 130 },
      { form: 'Syrups & Suspensions', potencies: ['2.5mg/5ml'], packSizes: [1], baseMrp: 140, unit: 'Bottle' }
    ],
    brands: ['Xyzal', 'T-Day', 'Pharmigo-LevoC', 'Levozet', 'Allevo']
  },
  {
    salt: 'Fexofenadine HCl',
    category: 'Tablets',
    forms: [
      { form: 'Tablets', potencies: ['60mg', '120mg', '180mg'], packSizes: [10, 20], baseMrp: 260 },
      { form: 'Syrups & Suspensions', potencies: ['30mg/5ml'], packSizes: [1], baseMrp: 180, unit: 'Bottle' }
    ],
    brands: ['Telfast', 'Fexit', 'Pharmigo-Fexo', 'Allegra', 'Fenadin']
  },
  {
    salt: 'Montelukast Sodium',
    category: 'Tablets',
    forms: [{ form: 'Tablets', potencies: ['4mg Chewable', '5mg Chewable', '10mg'], packSizes: [14, 28], baseMrp: 340 }],
    brands: ['Singulair', 'Montiget', 'Pharmigo-Monte', 'Airast', 'Myteka']
  },
  {
    salt: 'Salbutamol (Albuterol)',
    category: 'Inhalers',
    forms: [
      { form: 'Inhalers', potencies: ['100mcg 200 Doses Inhaler'], packSizes: [1], baseMrp: 320, unit: 'Inhaler' },
      { form: 'Syrups & Suspensions', potencies: ['2mg/5ml'], packSizes: [1], baseMrp: 85, unit: 'Bottle' }
    ],
    brands: ['Ventolin', 'Salbo', 'Pharmigo-Vento', 'Asthalin', 'Aerolin']
  },
  {
    salt: 'Salmeterol + Fluticasone',
    category: 'Inhalers',
    forms: [{ form: 'Inhalers', potencies: ['25/50mcg', '25/125mcg', '25/250mcg'], packSizes: [1], baseMrp: 850, unit: 'Inhaler' }],
    brands: ['Seretide Evohaler', 'Seroflo', 'Pharmigo-Seretide', 'Flutiform Alternative', 'AirFluSal']
  },

  // --- PSYCHOTROPICS & NEUROLOGY (NARCOTICS CONTROLLED) ---
  {
    salt: 'Alprazolam',
    category: 'Tablets',
    isNarcotic: true,
    forms: [{ form: 'Tablets', potencies: ['0.25mg', '0.5mg', '1mg'], packSizes: [30, 50], baseMrp: 180 }],
    brands: ['Xanax', 'Alp', 'Pharmigo-Alpra', 'Zolax', 'Anxit']
  },
  {
    salt: 'Clonazepam',
    category: 'Tablets',
    isNarcotic: true,
    forms: [{ form: 'Tablets', potencies: ['0.5mg', '1mg', '2mg'], packSizes: [30], baseMrp: 210 }],
    brands: ['Rivotril', 'Clonapam', 'Pharmigo-Clona', 'Epizam', 'Klonopin']
  },
  {
    salt: 'Diazepam',
    category: 'Tablets',
    isNarcotic: true,
    forms: [
      { form: 'Tablets', potencies: ['2mg', '5mg', '10mg'], packSizes: [30, 100], baseMrp: 120 },
      { form: 'Injections', potencies: ['10mg/2ml'], packSizes: [5], baseMrp: 180, unit: 'Ampoules' }
    ],
    brands: ['Valium', 'Valpam', 'Pharmigo-Diaze', 'Paxum', 'Stesolid']
  },
  {
    salt: 'Escitalopram Oxalate',
    category: 'Tablets',
    forms: [{ form: 'Tablets', potencies: ['5mg', '10mg', '20mg'], packSizes: [14, 28], baseMrp: 380 }],
    brands: ['Cipralex', 'Nexito', 'Pharmigo-Escita', 'Lopram', 'Esita']
  },
  {
    salt: 'Pregabalin',
    category: 'Capsules',
    forms: [{ form: 'Capsules', potencies: ['50mg', '75mg', '100mg', '150mg'], packSizes: [14, 28], baseMrp: 450 }],
    brands: ['Lyrica', 'Gabica', 'Pharmigo-Prega', 'Prex', 'Gaba-P']
  },

  // --- VITAMINS, MINERALS & SUPPLEMENTS ---
  {
    salt: 'Cholecalciferol (Vitamin D3)',
    category: 'Injections',
    forms: [
      { form: 'Injections', potencies: ['200,000 IU Oral/IM 1ml Ampoule'], packSizes: [1], baseMrp: 180, unit: 'Ampoule' },
      { form: 'Tablets', potencies: ['5000 IU Softgel', '50,000 IU Capsule'], packSizes: [30], baseMrp: 480, unit: 'Bottle' }
    ],
    brands: ['Sunny D', 'Indrop-D', 'Pharmigo-D3', 'D-Max', 'Osteo-D', 'Z-D3']
  },
  {
    salt: 'Calcium Carbonate + Vitamin D3',
    category: 'Tablets',
    forms: [
      { form: 'Tablets', potencies: ['600mg / 400 IU'], packSizes: [30], baseMrp: 280 },
      { form: 'Sachets & Powders', potencies: ['Effervescent 1000mg'], packSizes: [10, 20], baseMrp: 340, unit: 'Tube' }
    ],
    brands: ['CAC 1000 Plus', 'Caltrate-D', 'Pharmigo-CalD', 'Os-Cal', 'MaxCal-D', 'Calcee']
  },
  {
    salt: 'Vitamin C (Ascorbic Acid) + Zinc',
    category: 'Tablets',
    forms: [{ form: 'Tablets', potencies: ['500mg Chewable', '1000mg Effervescent'], packSizes: [20, 40], baseMrp: 190 }],
    brands: ['Cevit', 'C-Vite', 'Pharmigo-CZ', 'Surbex-Z Alternative', 'Redoxon', 'Cecon']
  },
  {
    salt: 'Iron Hydroxide Polymaltose + Folic Acid',
    category: 'Tablets',
    forms: [
      { form: 'Tablets', potencies: ['100mg / 0.35mg Chewable'], packSizes: [30], baseMrp: 240 },
      { form: 'Syrups & Suspensions', potencies: ['50mg/5ml 120ml'], packSizes: [1], baseMrp: 180, unit: 'Bottle' }
    ],
    brands: ['Fefol', 'Maltofer', 'Bisleri', 'Pharmigo-Iron', 'Iberet Folic', 'Ferose']
  },
  {
    salt: 'Vitamin B1 + B6 + B12 (Neurotropic)',
    category: 'Tablets',
    forms: [
      { form: 'Tablets', potencies: ['Forte Coated'], packSizes: [30, 50], baseMrp: 320 },
      { form: 'Injections', potencies: ['3ml Ampoules'], packSizes: [5], baseMrp: 410, unit: 'Ampoules' }
    ],
    brands: ['Neurobion', 'Methycobal Alternative', 'Pharmigo-Neuro', 'Nervex', 'B-Plex']
  },

  // --- TOPICAL CREAMS, OINTMENTS & DERMA ---
  {
    salt: 'Fusidic Acid',
    category: 'Ointments & Creams',
    forms: [{ form: 'Ointments & Creams', potencies: ['2% 15g Cream', '2% 15g Ointment'], packSizes: [1], baseMrp: 160, unit: 'Tube' }],
    brands: ['Fucidin', 'Foban', 'Pharmigo-Fusi', 'Fusi-B Alternative', 'Dermofucin']
  },
  {
    salt: 'Clobetasol Propionate',
    category: 'Ointments & Creams',
    forms: [{ form: 'Ointments & Creams', potencies: ['0.05% 20g Cream', '0.05% 20g Ointment'], packSizes: [1], baseMrp: 140, unit: 'Tube' }],
    brands: ['Dermovate', 'Clobederm', 'Pharmigo-Cloba', 'Tenovate', 'Clobet']
  },
  {
    salt: 'Clotrimazole',
    category: 'Ointments & Creams',
    forms: [{ form: 'Ointments & Creams', potencies: ['1% 20g Cream', '1% 20ml Solution'], packSizes: [1], baseMrp: 120, unit: 'Tube' }],
    brands: ['Canesten', 'Candizole', 'Pharmigo-Clotri', 'Mycelex', 'Fungizole']
  },
  {
    salt: 'Silver Sulfadiazine (Burn Cream)',
    category: 'Ointments & Creams',
    forms: [{ form: 'Ointments & Creams', potencies: ['1% 50g Jar', '1% 250g Jar'], packSizes: [1], baseMrp: 180, unit: 'Jar' }],
    brands: ['Silvadene', 'Quench', 'Pharmigo-Burn', 'Burnol Alternative', 'Silverderm']
  },
  {
    salt: 'Povidone Iodine (Pyodine)',
    category: 'Ointments & Creams',
    forms: [
      { form: 'Syrups & Suspensions', potencies: ['10% Solution 60ml', '10% Solution 120ml', '10% Solution 450ml'], packSizes: [1], baseMrp: 160, unit: 'Bottle' },
      { form: 'Ointments & Creams', potencies: ['10% 20g Ointment'], packSizes: [1], baseMrp: 140, unit: 'Tube' }
    ],
    brands: ['Pyodine', 'Betadine', 'Pharmigo-Iodine', 'Povi-Derm', 'Antisep']
  },

  // --- EYE & EAR DROPS ---
  {
    salt: 'Tobramycin + Dexamethasone',
    category: 'Eye / Ear Drops',
    forms: [{ form: 'Eye / Ear Drops', potencies: ['0.3%/0.1% 5ml Eye Drops'], packSizes: [1], baseMrp: 210, unit: 'Bottle' }],
    brands: ['Tobradex', 'Toba-Dex', 'Pharmigo-TobraD', 'Obradex', 'Eyedex']
  },
  {
    salt: 'Artificial Tears (Carboxymethylcellulose)',
    category: 'Eye / Ear Drops',
    forms: [{ form: 'Eye / Ear Drops', potencies: ['0.5% 10ml', '1% 10ml'], packSizes: [1], baseMrp: 240, unit: 'Bottle' }],
    brands: ['Refresh Tears', 'Tears Naturale', 'Pharmigo-Tears', 'Moist-Eye', 'Lacrilube']
  }
];

// 3. Surgical & Medical Devices Database
const SURGICAL_ITEMS = [
  { name: 'Auto-Disable Syringe 3cc with Needle 23G', cat: 'Surgicals & Medical Devices', salt: 'Sterile Disposable Syringe', mrp: 18, pack: 100, unit: 'Box' },
  { name: 'Auto-Disable Syringe 5cc with Needle 22G', cat: 'Surgicals & Medical Devices', salt: 'Sterile Disposable Syringe', mrp: 22, pack: 100, unit: 'Box' },
  { name: 'Insulin Syringe 1cc 100 units 31G (Short Needle)', cat: 'Surgicals & Medical Devices', salt: 'Ultra-Fine Insulin Syringe', mrp: 25, pack: 100, unit: 'Box' },
  { name: 'IV Cannula with Injection Port 18G (Green)', cat: 'Surgicals & Medical Devices', salt: 'Intravenous Cannula / Catheter', mrp: 75, pack: 50, unit: 'Box' },
  { name: 'IV Cannula with Injection Port 20G (Pink)', cat: 'Surgicals & Medical Devices', salt: 'Intravenous Cannula / Catheter', mrp: 75, pack: 50, unit: 'Box' },
  { name: 'IV Cannula with Injection Port 22G (Blue)', cat: 'Surgicals & Medical Devices', salt: 'Intravenous Cannula / Catheter', mrp: 75, pack: 50, unit: 'Box' },
  { name: 'IV Cannula with Injection Port 24G (Yellow - Pediatric)', cat: 'Surgicals & Medical Devices', salt: 'Intravenous Cannula / Catheter', mrp: 85, pack: 50, unit: 'Box' },
  { name: 'IV Infusion Set with Air Vent & Micro-Dropper', cat: 'Surgicals & Medical Devices', salt: 'Intravenous Drip Set', mrp: 65, pack: 50, unit: 'Box' },
  { name: 'Surgical Microporous Paper Tape 1 inch x 10 yards', cat: 'Surgicals & Medical Devices', salt: 'Hypoallergenic Surgical Tape', mrp: 120, pack: 12, unit: 'Box' },
  { name: 'Surgical Microporous Paper Tape 2 inch x 10 yards', cat: 'Surgicals & Medical Devices', salt: 'Hypoallergenic Surgical Tape', mrp: 220, pack: 6, unit: 'Box' },
  { name: 'Cotton Crepe Bandage 3 inch (Elastic)', cat: 'Surgicals & Medical Devices', salt: 'Support & Compression Bandage', mrp: 110, pack: 12, unit: 'Dozen' },
  { name: 'Cotton Crepe Bandage 4 inch (Elastic)', cat: 'Surgicals & Medical Devices', salt: 'Support & Compression Bandage', mrp: 145, pack: 12, unit: 'Dozen' },
  { name: 'Cotton Crepe Bandage 6 inch (Elastic)', cat: 'Surgicals & Medical Devices', salt: 'Support & Compression Bandage', mrp: 195, pack: 12, unit: 'Dozen' },
  { name: 'Sterilized Absorbent Cotton Wool 500g Roll', cat: 'Surgicals & Medical Devices', salt: '100% Pure Surgical Cotton', mrp: 380, pack: 1, unit: 'Roll' },
  { name: 'Sterilized Gauze Swabs 4x4 inch (100 Pads)', cat: 'Surgicals & Medical Devices', salt: 'Sterile Hydrophilic Gauze', mrp: 420, pack: 100, unit: 'Pack' },
  { name: 'Examination Latex Gloves Powder-Free (Medium / Large)', cat: 'Surgicals & Medical Devices', salt: 'Medical Disposable Gloves', mrp: 1250, pack: 100, unit: 'Box' },
  { name: 'Nitrile Examination Gloves Blue Powder-Free (Large)', cat: 'Surgicals & Medical Devices', salt: 'Synthetic Nitrile Exam Gloves', mrp: 1650, pack: 100, unit: 'Box' },
  { name: 'Blood Glucose Test Strips 50s (Accu-Chek / On-Call)', cat: 'Surgicals & Medical Devices', salt: 'Capillary Blood Glucose Strips', mrp: 1850, pack: 50, unit: 'Vial' },
  { name: 'Sterile Blood Lancets 30G (Twist Top)', cat: 'Surgicals & Medical Devices', salt: 'Universal Blood Lancets', mrp: 280, pack: 100, unit: 'Box' },
  { name: 'Digital Rigid Clinical Thermometer (C / F)', cat: 'Surgicals & Medical Devices', salt: 'Fast Read Medical Thermometer', mrp: 320, pack: 1, unit: 'Piece' },
  { name: 'Digital Blood Pressure Monitor (Upper Arm with Cuff)', cat: 'Surgicals & Medical Devices', salt: 'Oscillometric Sphygmomanometer', mrp: 3850, pack: 1, unit: 'Device' },
  { name: 'Urine Drainage Bag 2000ml with Anti-Reflux Valve', cat: 'Surgicals & Medical Devices', salt: 'Sterile Urinary Drainage System', mrp: 95, pack: 10, unit: 'Pack' },
  { name: 'Foley Catheter 2-Way Siliconized Latex (16Fr / 18Fr)', cat: 'Surgicals & Medical Devices', salt: 'Sterile Balloon Retention Catheter', mrp: 160, pack: 10, unit: 'Box' },
  { name: 'Adhesive First Aid Band-Aid Strips (Waterproof)', cat: 'Surgicals & Medical Devices', salt: 'Antiseptic Wound Dressing Strip', mrp: 180, pack: 100, unit: 'Box' }
];

// 4. Baby Care & Infant Nutrition Database
const BABY_CARE_ITEMS = [
  { name: 'Infant Milk Formula Step 1 (0-6 Months) 400g Tin', cat: 'Baby Care & Milk', salt: 'Fortified Infant Formula + Iron', mrp: 1750, pack: 1, unit: 'Tin' },
  { name: 'Follow-Up Formula Step 2 (6-12 Months) 400g Tin', cat: 'Baby Care & Milk', salt: 'Follow-on Formula with DHA', mrp: 1750, pack: 1, unit: 'Tin' },
  { name: 'Growing-Up Milk Step 3 (1-3 Years) 900g Tin', cat: 'Baby Care & Milk', salt: 'Growing-Up Toddler Formula', mrp: 3450, pack: 1, unit: 'Tin' },
  { name: 'Lactose-Free Special Infant Milk 400g Tin', cat: 'Baby Care & Milk', salt: 'Lactose-Free Nutrition Formula', mrp: 2150, pack: 1, unit: 'Tin' },
  { name: 'Baby Wheat & Apple Cereal with Milk 175g', cat: 'Baby Care & Milk', salt: 'Iron-Fortified Infant Cereal', mrp: 420, pack: 1, unit: 'Box' },
  { name: 'Baby Premium Diapers Small (3-6 kg) 48s', cat: 'Baby Care & Milk', salt: 'Ultra Absorbent Air-Dry Diapers', mrp: 1850, pack: 48, unit: 'Pack' },
  { name: 'Baby Premium Diapers Medium (6-11 kg) 44s', cat: 'Baby Care & Milk', salt: 'Ultra Absorbent Air-Dry Diapers', mrp: 1850, pack: 44, unit: 'Pack' },
  { name: 'Baby Premium Diapers Large (9-14 kg) 40s', cat: 'Baby Care & Milk', salt: 'Ultra Absorbent Air-Dry Diapers', mrp: 1850, pack: 40, unit: 'Pack' },
  { name: 'Baby Wet Wipes with Aloe Vera & Chamomile 72s', cat: 'Baby Care & Milk', salt: 'Alcohol-Free Hypoallergenic Wipes', mrp: 290, pack: 72, unit: 'Pack' },
  { name: 'Gripe Water for Colic Relief 120ml', cat: 'Baby Care & Milk', salt: 'Dill Oil + Sodium Bicarbonate', mrp: 95, pack: 1, unit: 'Bottle' },
  { name: 'Baby BPA-Free Feeding Bottle 250ml with Silicone Teat', cat: 'Baby Care & Milk', salt: 'Anti-Colic Feeding Bottle', mrp: 380, pack: 1, unit: 'Piece' }
];

// 5. Cosmetics, Skin & Personal Care
const COSMETICS_ITEMS = [
  { name: 'Sunblock Cream SPF 60+ with Zinc & Titanium 50g', cat: 'Cosmetics & Skin Care', salt: 'Broad Spectrum UVA/UVB Photostable', mrp: 580, pack: 1, unit: 'Tube' },
  { name: 'Medicated Anti-Acne Cleansing Bar Soap 100g', cat: 'Cosmetics & Skin Care', salt: 'Salicylic Acid + Tea Tree Oil', mrp: 240, pack: 1, unit: 'Bar' },
  { name: 'Anti-Dandruff Treatment Shampoo with Zinc Pyrithione 120ml', cat: 'Cosmetics & Skin Care', salt: 'Ketoconazole 2% + Zinc Pyrithione', mrp: 420, pack: 1, unit: 'Bottle' },
  { name: 'Intense Moisturizing Ceramide Lotion 200ml', cat: 'Cosmetics & Skin Care', salt: 'Ceramides + Hyaluronic Acid', mrp: 680, pack: 1, unit: 'Bottle' },
  { name: 'Antiseptic Hand Sanitizer Gel 500ml Pump Bottle', cat: 'Cosmetics & Skin Care', salt: '75% Ethyl Alcohol + Glycerin', mrp: 340, pack: 1, unit: 'Bottle' }
];

const generatedProducts = [];
let idCounter = 1;

// Function to generate realistic rack location
function getRack(index) {
  const letters = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
  const l = letters[index % letters.length];
  const shelf = ((index % 12) + 1);
  return `Rack ${l}-${shelf}`;
}

// Function to generate realistic SKU
function getSku(index) {
  return `896${String(10000000 + index).slice(1)}`;
}

// --- GENERATE ALL ITEMS ---

// A. Flagship Pharmigo Brand Line
console.log('Generating Pharmigo flagship product lines...');
MOLECULES.forEach(m => {
  m.forms.forEach(f => {
    f.potencies.forEach(pot => {
      f.packSizes.forEach(pk => {
        const prodName = `Pharmigo-${m.brands[0]} ${pot} (${f.form.split(' ')[0]})`;
        const mrp = Math.round(f.baseMrp * (pot.includes('g') && !pot.includes('m') ? 1.6 : 1.1));
        const tp = Math.round(mrp * 0.85 * 100) / 100;
        generatedProducts.push({
          id: `p_${String(idCounter++).padStart(6, '0')}`,
          name: prodName,
          salt: m.salt,
          company: 'Pharmigo Healthcare',
          category: f.form,
          packSize: pk,
          packSizeUnit: f.unit || (f.form.includes('Tab') ? 'Tablets' : f.form.includes('Cap') ? 'Capsules' : 'Units'),
          salePrice: mrp,
          mrp: mrp,
          tp: tp,
          tpPercent: 15,
          discountPercent: 0,
          sku: getSku(idCounter),
          brand: `Pharmigo ${m.brands[0]}`,
          rackLocation: getRack(idCounter),
          isNarcotic: !!m.isNarcotic,
          minStockAlert: 10,
          isActive: true
        });
      });
    });
  });
});

// B. Commercial Pakistani Brand Line across All Companies
console.log('Generating cross-company Pakistan DRAP catalog...');
let targetCount = 10800;
let compIdx = 0;

outerLoop:
while (generatedProducts.length < targetCount) {
  for (let mIdx = 0; mIdx < MOLECULES.length; mIdx++) {
    const m = MOLECULES[mIdx];
    const company = COMPANIES[compIdx % COMPANIES.length];
    compIdx++;

    for (let fIdx = 0; fIdx < m.forms.length; fIdx++) {
      const f = m.forms[fIdx];
      for (let pIdx = 0; pIdx < f.potencies.length; pIdx++) {
        const pot = f.potencies[pIdx];
        const brandName = m.brands[(idCounter + compIdx) % m.brands.length];
        const pk = f.packSizes[idCounter % f.packSizes.length];

        const prodName = `${brandName} ${pot} (${f.form.split(' ')[0]})`;
        const priceVariation = 1 + (((idCounter % 9) - 4) * 0.04);
        const mrp = Math.max(30, Math.round(f.baseMrp * priceVariation));
        const tp = Math.round(mrp * 0.85 * 100) / 100;

        generatedProducts.push({
          id: `p_${String(idCounter++).padStart(6, '0')}`,
          name: prodName,
          salt: m.salt,
          company: company,
          category: f.form,
          packSize: pk,
          packSizeUnit: f.unit || (f.form.includes('Tab') ? 'Tablets' : f.form.includes('Cap') ? 'Capsules' : 'Units'),
          salePrice: mrp,
          mrp: mrp,
          tp: tp,
          tpPercent: 15,
          discountPercent: 0,
          sku: getSku(idCounter),
          brand: brandName,
          rackLocation: getRack(idCounter),
          isNarcotic: !!m.isNarcotic,
          minStockAlert: 10,
          isActive: true
        });

        if (generatedProducts.length >= targetCount - 500) {
          break outerLoop;
        }
      }
    }
  }
}

// C. Surgicals & Medical Devices
console.log('Adding Surgical & Medical Devices...');
SURGICAL_ITEMS.forEach(it => {
  ['Pharmigo Surgical', 'Becton Dickinson (BD)', 'B. Braun', '3M Healthcare'].forEach(cmp => {
    const mrp = it.mrp;
    const tp = Math.round(mrp * 0.85 * 100) / 100;
    generatedProducts.push({
      id: `p_${String(idCounter++).padStart(6, '0')}`,
      name: `${cmp.split(' ')[0]} ${it.name}`,
      salt: it.salt,
      company: cmp,
      category: it.cat,
      packSize: it.pack,
      packSizeUnit: it.unit,
      salePrice: mrp,
      mrp: mrp,
      tp: tp,
      tpPercent: 15,
      discountPercent: 0,
      sku: getSku(idCounter),
      brand: cmp.split(' ')[0],
      rackLocation: 'Rack S-1 (Surgicals)',
      isNarcotic: false,
      minStockAlert: 10,
      isActive: true
    });
  });
});

// D. Baby Care & Nutrition
console.log('Adding Baby Care & Infant Nutrition...');
BABY_CARE_ITEMS.forEach(it => {
  ['Meiji Co.', 'Nestle Health Science', 'Abbott Nutrition', 'Pharmigo BabyCare'].forEach(cmp => {
    const mrp = it.mrp;
    const tp = Math.round(mrp * 0.85 * 100) / 100;
    generatedProducts.push({
      id: `p_${String(idCounter++).padStart(6, '0')}`,
      name: `${cmp.split(' ')[0]} ${it.name}`,
      salt: it.salt,
      company: cmp,
      category: it.cat,
      packSize: it.pack,
      packSizeUnit: it.unit,
      salePrice: mrp,
      mrp: mrp,
      tp: tp,
      tpPercent: 15,
      discountPercent: 0,
      sku: getSku(idCounter),
      brand: cmp.split(' ')[0],
      rackLocation: 'Rack B-1 (Baby Care)',
      isNarcotic: false,
      minStockAlert: 10,
      isActive: true
    });
  });
});

// E. Cosmetics & Skin Care
console.log('Adding Cosmetics & Derma lines...');
COSMETICS_ITEMS.forEach(it => {
  ['Pharmigo DermaCare', 'Stiefel (GSK Derma)', 'Neutrogena Alternative', 'CeraVe Alternative'].forEach(cmp => {
    const mrp = it.mrp;
    const tp = Math.round(mrp * 0.85 * 100) / 100;
    generatedProducts.push({
      id: `p_${String(idCounter++).padStart(6, '0')}`,
      name: `${cmp.split(' ')[0]} ${it.name}`,
      salt: it.salt,
      company: cmp,
      category: it.cat,
      packSize: it.pack,
      packSizeUnit: it.unit,
      salePrice: mrp,
      mrp: mrp,
      tp: tp,
      tpPercent: 15,
      discountPercent: 0,
      sku: getSku(idCounter),
      brand: cmp.split(' ')[0],
      rackLocation: 'Rack C-1 (Cosmetics)',
      isNarcotic: false,
      minStockAlert: 10,
      isActive: true
    });
  });
});

console.log(`Total Products Generated: ${generatedProducts.length}`);

// Write to pharmigo_database.json
currentDb.pharmigo_products = generatedProducts;
// Ensure all batches are zeroed
currentDb.pharmigo_batches = (currentDb.pharmigo_batches || []).map(b => ({
  ...b,
  stockQty: 0,
  freeBonusQty: 0
}));

fs.writeFileSync(dbPath, JSON.stringify(currentDb, null, 2), 'utf8');

// Write standalone master_products.json to public directory for ultra-fast browser hydration
const publicDataDir = path.resolve(__dirname, '..', 'public', 'data');
if (!fs.existsSync(publicDataDir)) fs.mkdirSync(publicDataDir, { recursive: true });
const masterPath = path.join(publicDataDir, 'master_products.json');
fs.writeFileSync(masterPath, JSON.stringify(generatedProducts), 'utf8');
console.log(`Saved master_products.json to public/data/ (${generatedProducts.length} items)`);

// Sync to dist if present
const distDataDir = path.resolve(__dirname, '..', 'dist', 'data');
if (fs.existsSync(distDataDir)) {
  fs.writeFileSync(path.join(distDataDir, 'master_products.json'), JSON.stringify(generatedProducts), 'utf8');
  console.log(`Synced master_products.json to dist/data/`);
}

// Generate CSV export for easy bulk import into Excel/CSV
const csvHeader = 'name,salt,company,category,packSize,packSizeUnit,tp,mrp,sku,rackLocation,minStockAlert,isNarcotic,initialStock\n';
const csvRows = generatedProducts.map(p => {
  const escapeCsv = (str) => `"${String(str || '').replace(/"/g, '""')}"`;
  return [
    escapeCsv(p.name),
    escapeCsv(p.salt),
    escapeCsv(p.company),
    escapeCsv(p.category),
    p.packSize,
    escapeCsv(p.packSizeUnit),
    p.tp,
    p.mrp,
    escapeCsv(p.sku),
    escapeCsv(p.rackLocation),
    p.minStockAlert,
    p.isNarcotic ? 'Yes' : 'No',
    0 // strictly 0 stock!
  ].join(',');
}).join('\n');

const csvPath = path.join(publicDataDir, 'pharmigo_10k_master_medicines.csv');
fs.writeFileSync(csvPath, csvHeader + csvRows, 'utf8');
console.log(`Saved pharmigo_10k_master_medicines.csv (${generatedProducts.length} rows)`);

if (fs.existsSync(distDataDir)) {
  fs.writeFileSync(path.join(distDataDir, 'pharmigo_10k_master_medicines.csv'), csvHeader + csvRows, 'utf8');
}

console.log(`Database updated successfully with ${generatedProducts.length} medicines and Stock = 0!`);
console.log('Sample Pharmigo product:', generatedProducts[0]);

