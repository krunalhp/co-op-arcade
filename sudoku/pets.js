// The paws overlap the panel rim so each mascot stays attached as the layout scales.
export function pet(dog) {
  return `<svg class="pet" viewBox="0 0 210 108" fill="none" stroke="currentColor" stroke-linejoin="round" stroke-linecap="round" stroke-width="3" aria-hidden="true">
    <g transform="${dog ? 'translate(210 0) scale(-1 1)' : ''}">
      <path fill="#ffd454" stroke-width="2.2" d="M27 36q-1 11-10 13 9 1 10 12 2-10 10-12-8-2-10-13Z"/>
      <path stroke="var(--tone)" stroke-width="4" d="M166 29l7-10m1 20 13-4M45 21l-6-6"/>
      <g fill="var(--fur)">
      ${
        dog
          ? `<path d="M57 70Q47 22 86 14Q100 6 111 11Q152 11 153 57Q164 88 114 91Q56 94 57 70Z"/>
      <path fill="var(--tone)" d="M75 20Q62 10 53 27Q33 60 51 65Q64 70 68 48Q71 30 75 20ZM131 18Q149 11 159 32Q174 63 156 65Q144 68 140 45Q137 26 131 18Z"/>
      <path fill="#fff3df" stroke="none" d="M87 64Q94 46 111 52Q134 57 125 76Q105 88 87 75Z"/>
      <path fill="#fb7582" d="M101 66q-1 13 6 13t6-14z"/>`
          : `<path d="M55 58Q52 27 59 9Q63 1 86 22Q101 17 120 21Q140 3 145 9Q151 15 151 51Q163 90 104 91Q44 94 55 58Z"/>
      <path stroke="none" fill="#ffb7b2" d="M62 31L64 15 76 25ZM131 24L141 15 143 32Z"/>
      <path stroke="var(--tone)" stroke-width="5" d="M97 23l1 7m10-7-1 7"/>
      <path d="M63 59l-16-4m16 12-15 3m94-11 16-4m-16 12 15 3" stroke-width="2.4"/>`
      }
      <g fill="currentColor" stroke="none"><ellipse cx="85" cy="51" rx="4.6" ry="6.6"/><ellipse cx="124" cy="51" rx="4.6" ry="6.6"/>
      <path d="M${dog ? '98 57q0-5 7-5t7 5q-1 5-7 5t-7-5' : '101 56q4-3 8 0l-4 5Z'}"/>
      <g fill="#ff9a97"><ellipse cx="77" cy="62" rx="7" ry="3.8"/><ellipse cx="133" cy="62" rx="7" ry="3.8"/></g></g>
      <path d="M96 63q4 7 9 0 5 7 10 0m-10 0v-4" fill="none" stroke-width="2.6"/>
      ${[61, 126].map((x) => `<g transform="translate(${x} 77)"><path d="M0 13C0-4 25-4 25 13C25 25 0 25 0 13Z"/><path d="M8 19v-5m9 5v-5" stroke-width="2"/></g>`).join('')}
      </g>
    </g></svg>`
}
