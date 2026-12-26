"""Release step: add fit.html to index.html and record the version in the shipped interface."""
page = open("index.html").read()

old = "[{version:`1.0.12`"
new = ("[{version:`1.0.13`,date:`Dec 26, 2026`,changes:[`Fits more phones and tablets; portrait only`]},"
       "{version:`1.0.12`")
assert page.count(old) == 1 and page.count("`Version 1.0.12`") == 1
page = page.replace(old, new).replace("`Version 1.0.12`", "`Version 1.0.13`")

end = page.rindex("</body>")
open("index.html", "w").write(page[:end] + open("app-ui/fit.html").read() + page[end:])
