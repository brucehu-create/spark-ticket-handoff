"""Windows x64. Verify local assets, extract only required files, run offline.
No download, npm scripts, global package installs or persistent API credentials.
"""
import argparse
import base64
import ctypes as ct
from ctypes import wintypes as win
import hashlib
import http.client
import json
import os
from pathlib import Path
import re
import secrets
import shutil
import socket
import subprocess
import sys
import tarfile
import tempfile
import time
import zipfile

APP = Path(__file__).resolve().parent
HARNESS = '241b2d51e9c5c8c6a12287e90ab6e1eddf0f18a6'
MODEL = 'Spark-X2.6-1.7B-Q4_K_M.gguf'
HF_SHA = '7abd9859c10924be3c583945456fa9b25d0569484876105a7b7376f7938fffb7'
ARCHIVE = {
    'source.zip': 'ddd67f3efaed03ce55b81c9d9ebc81d057d1dfcc5baeb823dd86996bed6413fc',
    'llama.zip': 'ca89c205048e38ec40f2408b8b9d1b5092db20c12e1ad4c71596c2c6f96a5c78',
    'fflate.tgz': base64.b64decode('tbZNuJrLwGUp3zshBtdy4W+ORxZuIh8a5ilyIEQDC5rY1f3U20JMry0Ll3WBzU58EZKsEuJFXhb5gwv8CsPvgA==').hex(),
}
CORE = ('model/edge-model-gateway.js', 'policy/repetition.js', 'extension/artifact-tool.js',
        'harness/protocol.js', 'extension/delivery-gate.js', 'policy/delivery-check.js',
        'policy/task-coach.js', 'policy/error-loop.js')


def verify(path, digest):
    with path.open('rb') as stream:
        actual = hashlib.file_digest(stream, 'sha512' if len(digest) == 128 else 'sha256').hexdigest()
    if actual != digest:
        raise ValueError('Integrity check failed for ' + path.name)


def prepare(assets, work):
    archives = assets / 'tools'
    for name, digest in ARCHIVE.items():
        verify(archives / name, digest)
    weights = assets / 'model' / MODEL
    if weights.is_symlink() or weights.stat().st_size != 1768720512:
        raise ValueError('Expected original 1,768,720,512-byte local GGUF')
    verify(weights, HF_SHA)
    print('Verified 3 archives and GGUF SHA-256', HF_SHA, flush=True)
    engine, core = work / 'cpu', work / 'core'
    engine.mkdir()
    core.mkdir()
    with zipfile.ZipFile(archives / 'llama.zip') as runtime:
        for name in runtime.namelist():
            if re.fullmatch(r'(ggml(-base|-cpu-[a-z0-9]+)?|libomp|llama(-common|-server-impl)?|mtmd)\.dll|llama-server\.exe', name):
                (engine / name).write_bytes(runtime.read(name))
    with zipfile.ZipFile(archives / 'source.zip') as source:
        for part in ('package.json', *('src/' + item for item in CORE)):
            dest = core / part
            dest.parent.mkdir(parents=True, exist_ok=True)
            dest.write_bytes(source.read(f'spark-ace-harness-{HARNESS}/packages/core/{part}'))
    with tarfile.open(archives / 'fflate.tgz', 'r:gz') as library:
        for part in ('package.json', 'esm/index.mjs', 'LICENSE'):
            dest = core / 'node_modules' / 'fflate' / part
            dest.parent.mkdir(parents=True, exist_ok=True)
            dest.write_bytes(library.extractfile('package/' + part).read())
    return weights, engine / 'llama-server.exe', core


def limit_processes():
    # This launcher enters a job before spawning. Only the launcher, CPU server
    # and Node host can coexist. No breakaway. Last job handle closes on exit.
    class ExtendedLimits(ct.Structure):
        _fields_ = [('per_process_time', ct.c_int64), ('job_time', ct.c_int64),
                    ('flags', win.DWORD), ('min_set', ct.c_size_t), ('max_set', ct.c_size_t),
                    ('active', win.DWORD), ('affinity', ct.c_size_t), ('priority', win.DWORD),
                    ('scheduling', win.DWORD), ('io', ct.c_uint64 * 6),
                    ('process_memory', ct.c_size_t), ('job_memory', ct.c_size_t),
                    ('peak_process', ct.c_size_t), ('peak_job', ct.c_size_t)]
    api = ct.WinDLL('kernel32', use_last_error=True)
    api.CreateJobObjectW.restype = win.HANDLE
    api.GetCurrentProcess.restype = win.HANDLE
    job = win.HANDLE(api.CreateJobObjectW(None, None))
    limits = ExtendedLimits(flags=0x2000 | 0x8 | 0x100, active=3, process_memory=6 * 1024**3)
    if not job or not api.SetInformationJobObject(job, 9, ct.byref(limits), ct.sizeof(limits)):
        raise ct.WinError(ct.get_last_error())
    if not api.AssignProcessToJobObject(job, win.HANDLE(api.GetCurrentProcess())):
        raise ct.WinError(ct.get_last_error())
    return job


def wait_for_cpu(server, port, token):
    for _ in range(240):
        if server.poll() is not None:
            raise RuntimeError('llama-server exited during startup. See local diagnostics.')
        check = http.client.HTTPConnection('127.0.0.1', port, timeout=1)
        try:
            check.request('GET', '/health', headers={'Authorization': 'Bearer ' + token})
            response = check.getresponse()
            if response.status == 200 and json.loads(response.read()).get('status') == 'ok':
                return
        except (OSError, http.client.HTTPException):
            pass
        finally:
            check.close()
        time.sleep(0.25)
    raise TimeoutError('CPU model did not become ready')


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--assets', type=Path, required=True)
    parser.add_argument('--node', default='node.exe')
    parser.add_argument('--probe', action='store_true')
    args = parser.parse_args()
    if sys.platform != 'win32' or ct.sizeof(ct.c_void_p) != 8:
        raise SystemExit('This pinned runner targets Windows x64.')
    root = args.assets.resolve(strict=True)
    if root.is_relative_to(APP):
        raise ValueError('Keep all assets and new runs outside the source tree')
    node = Path(shutil.which(args.node) or args.node).resolve(strict=True)
    job = limit_processes()
    with tempfile.TemporaryDirectory(prefix='isolated-', dir=root) as folder:
        work = Path(folder)
        weights, exe, core = prepare(root, work)
        env = {k: os.environ[k] for k in ('SystemRoot', 'WINDIR', 'SystemDrive', 'NUMBER_OF_PROCESSORS') if k in os.environ}
        env.update({k: str(work) for k in ('USERPROFILE', 'HOME', 'APPDATA', 'LOCALAPPDATA', 'TEMP', 'TMP', 'XDG_CACHE_HOME', 'HF_HOME', 'LLAMA_CACHE')})
        env.update(PATH=str(Path(env['SystemRoot']) / 'System32'), HF_HUB_OFFLINE='1', NO_PROXY='127.0.0.1')
        options = dict(cwd=work, env=env, creationflags=subprocess.CREATE_NO_WINDOW)
        if args.probe:
            sys.stdout.buffer.write(subprocess.check_output([exe, '--help'], **options, stderr=subprocess.STDOUT, timeout=20))
            return
        version = subprocess.check_output([node, '--version'], **options, timeout=10).decode().strip()
        if not re.fullmatch(r'v24\.\d+\.\d+', version) or int(version.split('.')[1]) < 11:
            raise ValueError('Use Node 24.11+ in the 24.x line')
        with socket.socket() as probe:
            probe.bind(('127.0.0.1', 0))
            port = probe.getsockname()[1]
        token = secrets.token_hex(32)
        keyfile = work / 'session.txt'
        keyfile.write_text(token + '\n', encoding='ascii')
        out = Path(tempfile.mkdtemp(prefix='run-', dir=root))
        server_args = [exe, '--model', weights, '--alias', 'Spark-X2.6-1.7B-Q4_K_M',
                       '--host', '127.0.0.1', '--port', str(port), '--api-key-file', keyfile,
                       '--offline', '--cache-ram', '0', '--no-agent', '--no-webui', '--no-slots', '--ctx-size', '4096',
                       '--threads', '6', '--threads-batch', '6', '--parallel', '1',
                       '--n-gpu-layers', '0', '--reasoning', 'off', '--jinja']
        command = [node, '--permission', '--disallow-code-generation-from-strings',
                   '--allow-fs-read=' + str(APP), '--allow-fs-read=' + str(core),
                   '--allow-fs-read=' + str(out), '--allow-fs-write=' + str(out),
                   APP / 'src' / 'run.mjs', core, out, str(port)]
        print('New run:', out.name, flush=True)
        with (out / 'private-server.log').open('wb') as log:
            server = subprocess.Popen(server_args, **options, stdout=log, stderr=log, stdin=subprocess.DEVNULL)
            try:
                wait_for_cpu(server, port, token)
                result = subprocess.run(command, **options, input=token.encode('ascii'), capture_output=True, timeout=360)
                sys.stdout.buffer.write(result.stdout)
                sys.stderr.buffer.write(result.stderr)
                result.check_returncode()
            finally:
                server.terminate()
                server.wait(timeout=10)
        verified = subprocess.run([sys.executable, '-I', '-B', APP / 'verify.py', out], **options, capture_output=True, timeout=20)
        sys.stdout.buffer.write(verified.stdout)
        sys.stderr.buffer.write(verified.stderr)
        verified.check_returncode()
        print('Open', out.name + '/handoff.html')


if __name__ == '__main__':
    main()
