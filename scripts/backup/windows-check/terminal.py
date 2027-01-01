# Windows only, fictitious data: runs the guided copy in a real console (ConPTY),
# types the answers, and checks the passphrase never appears on screen.
# Needs: pip install pywinpty, the Firestore emulator, and the fake gcloud/fetch beside this file.
import os
import re
import sys
import time

from winpty import PtyProcess

here = os.path.dirname(os.path.abspath(__file__))
root = os.path.abspath(os.path.join(here, '..', '..', '..'))
secret = 'segredo-ficticio-muito-longo-42'
env = dict(os.environ)
env['PATH'] = here + os.pathsep + env['PATH']  # gcloud.cmd
fake_google = os.path.join(here, 'fake-google.cjs').replace('\\', '/')
env['NODE_OPTIONS'] = '--require "' + fake_google + '"'

process = PtyProcess.spawn(['node', 'scripts/backup/copia.cjs', '--apenas-newshape'], cwd=root, env=env, dimensions=(50, 200))
screen = ''


def wait_for(text, seconds=90):
    global screen
    end = time.time() + seconds
    while time.time() < end:
        if re.search(text, re.sub(r'\x1b\[[0-9;?]*[A-Za-z]', '', screen)):
            return
        try:
            screen += process.read(4096)
        except EOFError:
            break
    print(screen)
    sys.exit('did not see: ' + text)


def answer(question, reply):
    wait_for(question)
    time.sleep(0.5)
    process.write(reply + '\r')


answer('em MB', '1')
answer('Leituras', '0')
answer('Escreve sim', 'sim')
answer('Frase de cifra', secret)
answer('Repete a frase', secret)
answer('Escreve COPIAR', 'COPIAR')
wait_for('revoke')
time.sleep(2)
plain = re.sub(r'\x1b\[[0-9;?]*[A-Za-z]', '', screen)
sys.stdout.reconfigure(encoding='utf-8')  # the runner's default would garble the log
print(plain)
if 'ligações partidas' not in plain or 'não aparece' not in plain:
    sys.exit('Portuguese accents did not reach the console intact')
if secret in plain or 'segredo' in plain:
    sys.exit('the passphrase was shown on screen')
folder = os.path.join(env['USERPROFILE'], 'newshape-backup')
files = [name for name in os.listdir(folder) if name.endswith('.json.enc')]
if len(files) != 1:
    sys.exit('expected one encrypted file, found ' + str(os.listdir(folder)))
open(os.path.join(root, 'copy-path.txt'), 'w').write(os.path.join(folder, files[0]))
print('ok: copy made in a Windows console, passphrase hidden')
