"""Shared steps for the browser suites."""

# Clicks the affirmative answer as soon as the in-app question box opens. An observer
# runs before the page's next task, so a test can read the result straight away.
_ACCEPT = """
new MutationObserver(() => {
  const box = document.querySelector('#ask-dialog[open]');
  box?.querySelector('[data-answer=discard],[data-answer=yes]')?.click();
}).observe(document, {subtree: true, childList: true, attributes: true, attributeFilter: ['open']});
"""

TOOLS = {
    'Live readings': ('instruments', 'metering'),
    'Step response': ('instruments', 'step'),
    'Frequency sweep': ('instruments', 'sweep'),
    'Relay capture': ('instruments', 'relay'),
    'Motor and dynamometer': ('instruments', 'motor'),
    'Wiring inspector': ('tools', 'inspect'),
    'Measurement log': ('tools', 'log'),
    'Troubleshooting': ('tools', 'fault'),
}


def accept_dialogs(page):
    """Agree to every question, both the app's own and the browser's unload prompt."""
    page.on('dialog', lambda d: d.accept())
    page.add_init_script(_ACCEPT)


def open_tool(page, label, tap=False):
    """Choose an instrument or tool from the menu bar."""
    menu, command = TOOLS[label]
    for target in (page.locator('#m24-' + menu), page.locator(f'[data-command="{command}"]')):
        target.tap() if tap else target.click()
