import asyncio
import base64

import pytest

pytest.importorskip("edge_tts")
pytest.importorskip("pydantic")

from braincore.app.tts import synthesize


@pytest.mark.smoke
def test_edge_tts_produces_audio():
    response = asyncio.run(synthesize("Hello, this is a test."))
    audio = base64.b64decode(response.audio_content)
    assert len(audio) > 0, "Edge TTS must produce non-empty audio"
    assert response.audio_encoding == "MP3"

