import React from 'react';

export default function GarmentIllustration({ type, color = '#c3cdd9' }) {
  const outlines = {
    tshirt: 'M78 50 50 65 30 104 59 120 72 100 72 194 168 194 168 100 181 120 210 104 190 65 162 50Q120 74 78 50Z',
    'oversized-tshirt': 'M76 46 42 62 19 121 59 137 70 114 70 201 170 201 170 114 181 137 221 121 198 62 164 46Q120 68 76 46Z',
    hoodie: 'M82 64 54 78 26 194 57 203 79 132 79 206 161 206 161 132 183 203 214 194 186 78 158 64 151 33Q120 12 89 33Z',
    shorts: 'M66 53 174 53 189 184 132 189 120 125 108 189 51 184Z',
    shirt: 'M91 44 55 65 30 122 61 138 76 108 76 201 164 201 164 108 179 138 210 122 185 65 149 44 120 67Z',
    'crop-top': 'M85 55 55 70 30 113 63 129 78 107 83 171 157 171 162 107 177 129 210 113 185 70 155 55Q120 80 85 55Z',
    cap: 'M53 130Q51 61 120 55 189 61 187 130L212 157Q164 184 75 155L53 145Z',
    'bucket-hat': 'M76 62Q120 47 164 62L181 139 212 170Q120 203 28 170L59 139Z'
  };
  return <svg viewBox="0 0 240 240" aria-hidden="true" focusable="false" className="garment-illustration">
    <ellipse cx="120" cy="218" rx="68" ry="6" fill="#000" opacity=".16" />
    <path d={outlines[type] || outlines.tshirt} fill={color} stroke="#182231" strokeWidth="2" strokeLinejoin="round" />
    <g fill="none" stroke="#182231" strokeWidth="2" opacity=".35">
      {['tshirt', 'oversized-tshirt', 'crop-top'].includes(type) && <path d={type === 'crop-top' ? 'M85 60Q120 91 155 60M84 165H156' : 'M80 53Q120 85 160 53M76 188H164'} />}
      {type === 'hoodie' && <path d="M89 67Q120 91 151 67L142 40Q120 27 98 40ZM99 160H141L153 190H87ZM79 198H161M110 85V119M130 85V119" />}
      {type === 'shorts' && <path d="M67 65H173M120 67V125M79 77 68 107M161 77 172 107M54 177 108 182M132 182 186 177" />}
      {type === 'shirt' && <><path d="M91 44 120 67 103 86 86 57M149 44 120 67 137 86 154 57M120 67V201M132 106H152V126H132Z" /><path strokeDasharray="2 16" strokeWidth="4" d="M125 94V189" /></>}
      {type === 'cap' && <path d="M54 130Q120 113 187 130M120 56Q94 86 103 120M120 56Q153 82 157 123M76 155Q141 141 187 130" />}
      {type === 'bucket-hat' && <path d="M76 62Q120 82 164 62M59 139Q120 158 181 139M35 167Q120 192 205 167M79 131Q120 142 161 131" />}
    </g>
    {!['shirt', 'shorts'].includes(type) && <path d="m112 108 8-9 8 9-8 9Z" fill="#fff" opacity=".55" />}
  </svg>;
}
