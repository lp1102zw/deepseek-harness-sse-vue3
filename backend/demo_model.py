"""Loopback Messages API fixture for running the SDK without credentials."""

import json
import re
import time
from contextlib import contextmanager
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from threading import Thread


def tool_response(name: str, arguments: dict) -> tuple[list[dict], str]:
    return [{"type": "tool_use", "id": f"demo_{name}", "name": name, "input": arguments}], "tool_use"


def text_response(*parts: str) -> tuple[list[dict], str]:
    return [{"type": "text", "parts": parts}], "end_turn"


def content_text(content: str | list[dict]) -> str:
    if isinstance(content, str):
        return content
    return "".join(part["text"] for part in content if part["type"] == "text")


def response_for(messages: list[dict]) -> tuple[list[dict], str]:
    user_blocks = [
        block
        for message in messages if message["role"] == "user"
        for block in (
            [{"type": "text", "text": message["content"]}]
            if isinstance(message["content"], str) else message["content"]
        )
    ]
    prompt = content_text(user_blocks)
    city = next((name for name in ("杭州", "成都") if name in prompt), None)
    details = re.search(r"(?<![0-9.+-])([0-9]{1,3})\s*天\s*([0-9]{1,3})\s*(?:夜|晚)", prompt)
    budget = re.search(r"(?<![0-9.+-])([0-9]{1,7})\s*元", prompt)
    if not (city and details and budget):
        return text_response("本地演示支持杭州和成都。请在需求中写明天数、晚数和预算，例如「杭州 2 天 1 夜，预算 800 元」。")

    days, nights = map(int, details.groups())
    amount = int(budget[1])
    if not (1 <= days <= 365 and 0 <= nights < days and amount <= 1_000_000):
        return text_response("请提供 1 至 365 天的行程，住宿晚数须少于天数，预算最多 100 万元。")

    results = {block["tool_use_id"]: content_text(block["content"]) for block in user_blocks if block["type"] == "tool_result"}
    lookup = results.get("demo_lookup_destination")
    calculation = results.get("demo_calculate_budget")
    if lookup is None:
        return tool_response("lookup_destination", {"city": city})
    costs = json.loads(lookup)
    if calculation is None:
        return tool_response("calculate_budget", {
            "budget": amount, "days": days, "nights": nights, "lodging": costs["住宿 / 晚"],
            "meals": costs["餐饮 / 天"], "transport": costs["市内交通 / 天"], "admission": costs["景点预留"],
        })

    totals = json.loads(calculation)
    total, balance = totals["预计支出"], totals["剩余预算"]
    difference = f"剩余 {balance} 元" if balance >= 0 else f"超出预算 {-balance} 元"
    highlights = costs["参考景点"]
    return text_response(
        f"{city} {days} 天 {nights} 夜 · 单人行程\n\n",
        f"预计支出 {total} 元，{difference}。住宿 {costs['住宿 / 晚'] * nights} 元、餐饮 {costs['餐饮 / 天'] * days} 元、"
        f"市内交通 {costs['市内交通 / 天'] * days} 元、景点预留 {costs['景点预留']} 元。\n\n",
        f"可把{highlights}安排进行程，根据开放时间调整顺序。费用为演示参考值，市外往返交通另计。",
    )


class DemoModel(BaseHTTPRequestHandler):
    def do_POST(self) -> None:
        if self.path != "/v1/messages":
            self.send_error(404)
            return
        if self.headers.get("x-api-key") != "local-fixture" and self.headers.get("Authorization") != "Bearer local-fixture":
            self.send_error(401)
            return
        try:
            request = json.loads(self.rfile.read(int(self.headers["Content-Length"])))
            blocks, reason = response_for(request["messages"])
            model = request["model"]
        except (KeyError, TypeError, ValueError):
            self.send_error(400, "Invalid local model request")
            return

        self.send_response(200)
        self.send_header("Content-Type", "text/event-stream")
        self.send_header("Connection", "close")
        self.end_headers()
        try:
            self.send_event("message_start", message={
                "id": "msg_local_fixture", "type": "message", "role": "assistant",
                "content": [], "model": model, "stop_reason": None, "stop_sequence": None,
                "usage": {"input_tokens": 12, "output_tokens": 0},
            })
            for index, block in enumerate(blocks):
                if block["type"] == "tool_use":
                    start = {**block, "input": {}}
                    deltas = [{"type": "input_json_delta", "partial_json": json.dumps(block["input"], ensure_ascii=False)}]
                else:
                    start = {"type": "text", "text": ""}
                    deltas = [{"type": "text_delta", "text": part} for part in block["parts"]]
                self.send_event("content_block_start", index=index, content_block=start)
                for delta in deltas:
                    time.sleep(0.16)
                    self.send_event("content_block_delta", index=index, delta=delta)
                self.send_event("content_block_stop", index=index)
            self.send_event("message_delta", delta={"stop_reason": reason, "stop_sequence": None}, usage={"output_tokens": 16})
            self.send_event("message_stop")
        except (BrokenPipeError, ConnectionResetError):
            pass

    def send_event(self, event: str, **fields) -> None:
        data = json.dumps({"type": event, **fields}, ensure_ascii=False)
        self.wfile.write(f"event: {event}\ndata: {data}\n\n".encode())
        self.wfile.flush()

    def log_message(self, *_args) -> None:
        pass


@contextmanager
def demo_endpoint():
    with ThreadingHTTPServer(("127.0.0.1", 0), DemoModel) as server:
        thread = Thread(target=server.serve_forever, kwargs={"poll_interval": 0.1}, daemon=True)
        thread.start()
        try:
            yield f"http://127.0.0.1:{server.server_port}/v1"
        finally:
            server.shutdown()
            thread.join()
