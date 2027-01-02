# Windows only, fictitious data: types the commands written in docs/BACKUP_ASUS.md
# into a real cmd window (ConPTY), with the versions of the computer that will make
# the copy. Run terminal.py first: it leaves the encrypted file these commands open.
import os
import re
import sys
import tempfile
import time

from winpty import PtyProcess

here = os.path.dirname(os.path.abspath(__file__))
root = os.path.abspath(os.path.join(here, '..', '..', '..'))
secret = 'segredo-ficticio-muito-longo-42'  # the one terminal.py used
ansi = re.compile(r'\x1b\][^\x07]*\x07|\x1b\[[0-9;?]*[A-Za-z]')
sys.stdout.reconfigure(encoding='utf-8')
with open(os.path.join(root, 'docs', 'BACKUP_ASUS.md'), encoding='utf-8') as guide:
    lines = [line for block in re.findall(r'^```\n(.*?)^```', guide.read(), re.S | re.M) for line in block.splitlines()]


def command(*parts):
    found = [line for line in lines if all(part in line for part in parts)]
    if len(found) != 1:
        sys.exit('expected one command in the guide with ' + str(parts) + ', found ' + str(found))
    return found[0]


def run(line, until, answers=(), env=None, seconds=600):
    """Types one command and returns (screen, exit code)."""
    process = PtyProcess.spawn(['cmd.exe', '/d'], cwd=root, env=env or dict(os.environ), dimensions=(60, 250))
    screen = ''

    def wait_for(pattern):
        nonlocal screen
        end = time.time() + seconds
        while time.time() < end:
            match = re.search(pattern, ansi.sub('', screen))
            if match:
                return match
            try:
                screen += process.read(4096)
            except EOFError:
                break
        print(ansi.sub('', screen))
        sys.exit('did not see ' + pattern + ' after: ' + line)

    wait_for('>')
    process.write(line + '\r')
    for question, reply in answers:
        wait_for(question)
        time.sleep(0.5)
        process.write(reply + '\r')
    wait_for(until)
    time.sleep(2)
    # The typed text keeps the caret, the output does not: only the result matches.
    process.write('echo NS^FIM-%errorlevel%\r')
    code = int(wait_for(r'NSFIM-(\d+)').group(1))
    process.terminate(force=True)
    plain = ansi.sub('', screen)
    print('>>> ' + line + '\n' + plain[-2500:])
    return plain, code


def expect(condition, message):
    if not condition:
        sys.exit(message)


for line, wanted in (('node -v', 'v26.15.1'), ('firebase --version', '16.0.1'),
                     ('gcloud --version', 'Google Cloud SDK 596.0.2'), ('java -version', 'version "25')):
    screen, _ = run(line, re.escape(wanted))

# 1. The tests, from the folder as extracted from the ZIP (no .git).
expect(not os.path.exists(os.path.join(root, '.git')), 'this must run on a ZIP extraction')
screen, code = run(command('emulators:exec', 'node --test'), r'Script exited \w+ \(code \d+\)')
expect(code == 0 and re.search(r'pass 33\b', screen) and re.search(r'fail 0\b', screen), 'tests did not pass 33/33')

# 2. The real Google Cloud CLI with no account: stop before reading anything.
#    The fake fetch is a second lock: it refuses any address that is not the emulator.
blocked = dict(os.environ, CLOUDSDK_CONFIG=tempfile.mkdtemp(), CLOUDSDK_CORE_DISABLE_PROMPTS='1',
               NODE_OPTIONS='--require "' + os.path.join(here, 'fake-google.cjs').replace('\\', '/') + '"')
blocked.pop('CLOUDSDK_AUTH_ACCESS_TOKEN', None)
_, code = run('gcloud auth print-access-token', r'(ERROR|gcloud auth login)', env=blocked)
expect(code != 0, 'this machine has a Google account: refusing to go on')
folder = os.path.join(os.environ['USERPROFILE'], 'newshape-backup')
before = sorted(os.listdir(folder))
screen, code = run(command('copia.cjs', '--apenas-newshape'), 'gcloud auth login\r?\n', env=blocked)
expect(code == 1 and 'Não consegui a chave temporária' in screen, 'the copy did not stop for lack of an account')
expect(sorted(os.listdir(folder)) == before, 'a file appeared without an account')

# 3. Opening the encrypted file again, then the restore proof in the emulator.
with open(os.path.join(root, 'copy-path.txt')) as saved:
    name = os.path.basename(saved.read().strip())
fill = lambda line: line.replace('NOME-DO-FICHEIRO.json.enc', name)
typed = [('Frase de cifra', secret)]
screen, code = run(fill(command('firestore-backup.cjs check')), r'users/workout_plans', typed)
expect(code == 0 and 'Ficheiro íntegro: 3 documentos' in screen and secret not in screen, 'check failed')
screen, code = run(fill(command('emulators:exec', 'firestore-backup.cjs restore')), r'Script exited \w+ \(code \d+\)', typed)
expect(code == 0 and 'Expected 3, found 3; missing 0, extra 0, different 0, new broken links 0' in screen, 'restore proof failed')
expect(secret not in screen, 'the passphrase was shown on screen')
print('ok: the commands in the guide work in cmd, from a ZIP, with the passphrase hidden')
