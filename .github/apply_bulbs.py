def sub(f, a, b):
    s = open(f).read()
    assert a in s, (f, a)
    open(f, 'w').write(s.replace(a, b))

f = 'public/christmas-theme.css'
# Wire height is 4.5 at x=60 and 3.25 at x=140; socket = wire - 2, bulb = wire + 7
for x, cx, ny, ncy in [('57.5', '60', '2.5', '11.5'), ('137.5', '140', '1.25', '10.25')]:
    sub(f, f'x%3D%22{x}%22%20y%3D%2212%22', f'x%3D%22{x}%22%20y%3D%22{ny}%22')
    sub(f, f'cx%3D%22{cx}%22%20cy%3D%2221%22', f'cx%3D%22{cx}%22%20cy%3D%22{ncy}%22')

sub('package.json', '"version": "1.0.9"', '"version": "1.0.10"')
sub('android/app/build.gradle', 'versionName "1.0.9"', 'versionName "1.0.10"')

u = 'src/components/UpdateChecker.tsx'
sub(u, "'Version 1.0.9'", "'Version 1.0.10'")
sub(u, "const CHANGELOG = [\n", "const CHANGELOG = [\n  { version: '1.0.10', date: 'Dec 26, 2026', changes: ['The white Christmas bulbs now hang from the wire'] },\n")

h = 'app-ui/interface.html'
sub(h, "var Ec=[", "var Ec=[{version:`1.0.10`,date:`Dec 26, 2026`,changes:[`The white Christmas bulbs now hang from the wire`]},")
sub(h, ":`Version 1.0.9`", ":`Version 1.0.10`")
