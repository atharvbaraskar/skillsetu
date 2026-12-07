from pathlib import Path
import sys

paths = Path(sys.argv[1]).read_text(encoding='utf-8').splitlines()
areas = {
    'Public web': ('apps/web/',),
    'Staff console': ('apps/admin/',),
    'API': ('services/api/',),
    'AI': ('services/ai/',),
    'Shared contracts/design/config': ('packages/',),
    'Infrastructure and CI': ('infra/', '.github/', 'compose.yaml', 'Dockerfile', 'scripts/', 'package.json', 'package-lock.json', 'tsconfig', 'eslint', '.npmrc'),
    'Documentation': ('docs/', 'README.md'),
}
print('## Changed areas')
for area, prefixes in areas.items():
    print(f'- {area}: {"changed" if any(p.startswith(prefixes) for p in paths) else "unchanged"}')
print('\nAll quality jobs run even if an area is unchanged; no security or build gate is skipped.')
