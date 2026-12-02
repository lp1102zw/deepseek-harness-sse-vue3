import json
import logging
from collections.abc import Callable
from pathlib import Path

from deepseek_harness import DeepSeekHarness
from deepseek_harness.models import Notification

LOGGER = logging.getLogger(__name__)
PLUGIN = Path(__file__).with_name("travel-tools.mjs").resolve()
PERSONA = (
    "你是单人旅行预算助手。用户请求规划杭州或成都时，先用 lookup_destination 查参考费用，"
    "再用 calculate_budget 计算，最后用中文回答。说明费用为演示参考值，市外往返交通另计。"
    "城市不在工具覆盖范围时，说明范围或根据用户给的成本只使用预算工具。"
)

# The minimal profile ships shell, image and working-directory tools. Disable
# those registrations before mounting this app's two read-only tools.
PROFILE_PATCH = [
    {"id": plugin_id, "disabled": True}
    for plugin_id in (
        "persistent-bash", "persistent-pwsh", "terminal-bash", "terminal-pwsh",
        "tool-fs", "tool-working-directory",
    )
] + [
    {"id": "session-log-deepseek", "disabled": True},
    {"insert": [{"id": "travel-tools", "name": PLUGIN.as_uri()}]},
]

Emit = Callable[[str, dict], None]


def text_blocks(content: list[dict]) -> str:
    return "\n".join(block["text"] for block in content if block.get("type") == "text")


def forward(notification: Notification, emit: Emit) -> None:
    if notification.method != "session.event":
        return
    event = notification.payload["event"]
    data = event.get("data", {})
    if event["type"] == "tool/call":
        arguments = data.get("arguments", "")
        if isinstance(arguments, str):
            try:
                arguments = json.loads(arguments)
            except ValueError:
                pass
        emit("tool_call", {"id": data["callId"], "name": data["name"], "arguments": arguments})
    elif event["type"] == "tool/result":
        message = data["message"]
        emit("tool_result", {
            "id": message["toolCallId"],
            "output": text_blocks(message["content"]),
            "is_error": message.get("isError", False),
        })
    elif event["type"] == "assistant/message":
        text = text_blocks(data["message"]["content"])
        if text:
            emit("answer", {"text": text})


def runtime_for(
    work: Path, model: str, api_key: str, base_url: str | None, *, native_cache: Path,
) -> DeepSeekHarness:
    workspace = work / "workspace"
    workspace.mkdir()
    patch = work / "travel.patch.yml"
    # JSON arrays are valid YAML and avoid platform-dependent path escaping.
    patch.write_text(json.dumps(PROFILE_PATCH), encoding="utf-8")
    return DeepSeekHarness(
        profile="sdk-minimal",
        patches=(str(patch),),
        dsh_home=str(work / "home"),
        cwd=str(workspace),
        api_key=api_key,
        base_url=base_url,
        model=model,
        max_tokens=2048,
        initialize_timeout_seconds=30,
        request_timeout_seconds=20,
        env={"DSH_SYSTEM_PROMPT": PERSONA, "PKG_NATIVE_CACHE_PATH": str(native_cache)},
    )


def run_agent(
    harness: DeepSeekHarness, session_id: str, prompt: str, emit: Emit,
) -> None:
    result = harness.run(
        [{"type": "text", "text": f"旅行需求：{prompt}"}],
        session_id=session_id,
        on_notification=lambda notification: forward(notification, emit),
    )
    if result.finish_reason != "completed" or not result.final_response.strip():
        reason = next(
            (event["data"]["reason"] for event in reversed(result.events) if event["type"] == "turn/end"),
            result.finish_reason,
        )
        LOGGER.warning("Harness session %s ended with %s", session_id, reason)
        emit("run_error", {"message": "智能体未能生成完整答复，请重试。"})
        return
    emit("run_done", {"answer": result.final_response})
