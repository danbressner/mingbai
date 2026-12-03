import http.server, time, functools, os
class H(http.server.SimpleHTTPRequestHandler):
    def do_GET(self):
        if self.path.startswith('/delay'):
            # /delay holds for 4 s; /delay?s=12 holds for 12
            secs = 4
            if '?s=' in self.path:
                try: secs = min(30, float(self.path.split('?s=')[1]))
                except ValueError: pass
            time.sleep(secs)
            self.send_response(200); self.send_header('Content-Type','image/gif'); self.end_headers()
            self.wfile.write(b'GIF89a')
            return
        super().do_GET()
http.server.HTTPServer(('127.0.0.1', 8124), functools.partial(H, directory=os.path.dirname(os.path.dirname(os.path.abspath(__file__))))).serve_forever()
