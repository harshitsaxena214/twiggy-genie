const BALLS = [
  [140, 152],
  [252, 144],
  [290, 236],
  [200, 286],
  [118, 246],
] as const;
const CORIANDER = [
  [150, 135],
  [262, 170],
  [178, 262],
  [235, 245],
  [205, 128],
] as const;

export const Kadai = () => (
  <svg viewBox="0 0 400 400" aria-hidden="true">
    <path
      d="M10 160h60v80H10zM330 160h60v80h-60z"
      fill="none"
      stroke="#1f1b1a"
      strokeWidth="16"
      strokeLinejoin="round"
    />
    <circle cx="200" cy="200" r="168" fill="#1f1b1a" />
    <circle cx="200" cy="200" r="150" fill="#38302d" />
    <circle cx="200" cy="200" r="138" fill="#c4491f" />
    <path d="M85 170c40-60 130-90 200-40 50 40 40 130-20 165-70 35-160 5-185-60-8-22-6-45 5-65z" fill="#d9602a" />
    <g fill="none" strokeWidth="15" strokeLinecap="round">
      <path d="M112 232c12 26 34 40 58 42M245 98c26 10 42 28 48 50" stroke="#4f7a34" />
      <path d="M108 172c4-24 18-42 36-52M296 220c-6 26-20 44-42 54" stroke="#a3261b" />
    </g>
    <g fill="#f6e6c4" stroke="#d29a55" strokeWidth="6" strokeLinejoin="round">
      <path d="m158 150 46-12 12 46-46 12zM228 172l44 14-14 44-44-14zM140 212l45 10-10 45-45-10zM204 236l46-6 6 46-46 6z" />
      <path d="m196 90 40 8-8 40-40-8z" />
    </g>
    <g fill="#3f7a35">
      {CORIANDER.map(([x, y]) => (
        <path key={x} d={`M${x} ${y}c-14-4-16-18-4-22 2-12 18-12 20 0 14 2 14 18 0 22-4 8-12 8-16 0z`} />
      ))}
    </g>
  </svg>
);

export const Idli = () => (
  <svg viewBox="0 0 400 400" aria-hidden="true">
    <circle cx="200" cy="200" r="190" fill="#c9cdcb" />
    <circle cx="200" cy="200" r="176" fill="#e6e9e7" />
    <circle cx="200" cy="200" r="158" fill="#d5dad7" />
    <path d="M60 250C90 120 230 60 330 110c10 120-90 230-220 220-30-20-48-46-50-80z" fill="#5d8a48" />
    <path d="M66 262C140 200 220 150 326 116" stroke="#86ad6c" strokeWidth="5" fill="none" />
    {[
      [138, 218],
      [214, 262],
      [196, 162],
    ].map(([x, y]) => (
      <g key={x}>
        <circle cx={x} cy={y} r="52" fill="#dcd8c9" />
        <circle cx={x} cy={y} r="48" fill="#fbf9f0" />
        <circle cx={x} cy={y} r="31" fill="#fffefa" />
      </g>
    ))}
    <circle cx="298" cy="176" r="50" fill="#a9afac" />
    <circle cx="298" cy="176" r="41" fill="#d0702a" />
    <path
      d="M276 168c10-8 20-6 26 2M296 192c8 4 18 2 22-6"
      stroke="#f0b35a"
      strokeWidth="7"
      strokeLinecap="round"
      fill="none"
    />
    <circle cx="298" cy="284" r="42" fill="#a9afac" />
    <circle cx="298" cy="284" r="34" fill="#f1f0dc" />
    <path d="M286 276c10-10 22-8 28 2-8 10-20 10-28-2zM288 296c8-4 14-2 18 4" fill="#4f7a34" />
  </svg>
);

export const GulabJamun = () => (
  <svg viewBox="0 0 400 400" aria-hidden="true">
    <circle cx="200" cy="200" r="188" fill="#9a6b22" />
    <circle cx="200" cy="200" r="174" fill="#cf9b41" />
    <circle cx="200" cy="200" r="152" fill="#a9762a" />
    <circle cx="200" cy="200" r="144" fill="#d98a2b" />
    <path d="M90 170c30-60 120-90 190-50-60 0-140 20-190 50z" fill="#eaa94a" />
    {BALLS.map(([x, y]) => (
      <g key={x}>
        <circle cx={x} cy={y} r="49" fill="#5a2513" />
        <circle cx={x} cy={y} r="44" fill="#7d351a" />
        <path
          d={`M${x - 26} ${y - 12}c6-14 20-20 34-16`}
          stroke="#c9784a"
          strokeWidth="8"
          strokeLinecap="round"
          fill="none"
        />
        <path d={`m${x - 4} ${y + 4} 16-6 6 8-16 8z`} fill="#8fb04f" />
      </g>
    ))}
    <path
      d="M176 200c16-10 30-6 44 4M190 220c14 2 24-2 34-12M206 184l12 24"
      stroke="#b3281a"
      strokeWidth="5"
      strokeLinecap="round"
      fill="none"
    />
  </svg>
);

export const Chilli = () => (
  <svg viewBox="0 0 120 120" aria-hidden="true">
    <path d="M84 26c22 34-6 74-66 80 34-18 40-40 42-72 4-12 16-16 24-8z" fill="#b3281a" />
    <path d="M70 30c0 26-6 44-22 58" stroke="#dd6a4c" strokeWidth="5" strokeLinecap="round" fill="none" />
    <path
      d="M62 36c4-14 18-18 26-8 2-8 8-14 16-16"
      stroke="#4f7a34"
      strokeWidth="9"
      strokeLinecap="round"
      fill="none"
    />
  </svg>
);

export const Leaf = () => (
  <svg viewBox="0 0 120 120" aria-hidden="true">
    <path d="M16 104C12 50 50 14 106 16c2 56-36 94-90 88z" fill="#3f6b35" />
    <path
      d="M16 104C44 74 70 48 96 26M44 76l-6-24M44 76l26 2M66 54l-4-20M66 54l22 2"
      stroke="#86ad6c"
      strokeWidth="4"
      strokeLinecap="round"
      fill="none"
    />
  </svg>
);

export const Pistachio = () => (
  <svg viewBox="0 0 120 120" aria-hidden="true">
    <path d="M60 8c36 14 48 60 22 92-14 16-34 16-46 0C10 68 24 22 60 8z" fill="#d9c08c" />
    <path d="M60 24c22 14 26 46 10 66-8 8-14 8-20 0-14-20-12-52 10-66z" fill="#86a645" />
    <path d="M58 38c-8 14-8 30-2 44" stroke="#b9cf7e" strokeWidth="5" strokeLinecap="round" fill="none" />
  </svg>
);
