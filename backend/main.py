from fastapi import FastAPI

app = FastAPI(title="DeepSeek Harness SSE")


@app.get("/api/health")
def health() -> dict[str, str]:
    return {"status": "ok"}
