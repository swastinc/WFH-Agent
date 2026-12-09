import os
from waitress import serve
from .app import app, PRODUCTION

if __name__ == '__main__':
    serve(app,host='0.0.0.0' if PRODUCTION else '127.0.0.1',port=int(os.getenv('PORT') or 3001),threads=8)
