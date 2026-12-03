const fs = require('fs');
const path = require('path');

const seedPath = path.resolve(__dirname, '..', 'src', 'services', 'seedData.ts');
const content = fs.readFileSync(seedPath, 'utf8');
const lines = content.split(/\r?\n/);

// Find index where p12 ends
let p12EndIdx = -1;
for (let i = 0; i < lines.length; i++) {
  if (lines[i].includes('id: "p12"') || lines[i].includes("id: 'p12'")) {
    // Find closing of p12
    for (let j = i; j < i + 30; j++) {
      if (lines[j].includes('agencyName: "Martin Dow & Allied Depot"')) {
        p12EndIdx = j;
        break;
      }
    }
    break;
  }
}

// Find index where p13 attributes start
let p13StartIdx = -1;
for (let i = p12EndIdx + 1; i < lines.length; i++) {
  if (lines[i].includes('Ibuprofen 400mg') && lines[i+1]?.includes('Abbott Laboratories')) {
    p13StartIdx = i;
    break;
  }
}

console.log('p12EndIdx:', p12EndIdx, 'p13StartIdx:', p13StartIdx);

if (p12EndIdx !== -1 && p13StartIdx !== -1) {
  const p1to12 = lines.slice(0, p12EndIdx + 1);
  const p13toEnd = lines.slice(p13StartIdx);
  const fixed = [
    ...p1to12,
    '  },',
    '  {',
    '    id: "p13",',
    '    name: "Brufen 400mg Tablets",',
    ...p13toEnd
  ];
  fs.writeFileSync(seedPath, fixed.join('\r\n'), 'utf8');
  console.log('Successfully cleaned seedData.ts! Total lines:', fixed.length);
}
