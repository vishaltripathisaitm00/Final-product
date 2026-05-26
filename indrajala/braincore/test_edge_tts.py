import asyncio
import edge_tts

async def main():
    try:
        text = "Hello, this is a test."
        voice = "en-IN-NeerjaNeural"
        print("Initializing communicate...")
        communicate = edge_tts.Communicate(text, voice)
        print("Streaming...")
        audio_data = b""
        async for chunk in communicate.stream():
            if chunk["type"] == "audio":
                audio_data += chunk["data"]
        print(f"Success! Audio length: {len(audio_data)}")
    except Exception as e:
        print(f"Error: {e}")

if __name__ == "__main__":
    asyncio.run(main())
