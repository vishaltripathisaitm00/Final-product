import requests
import json
import time
import sys

def main():
    base_url = "http://127.0.0.1:8000"
    objective = (
        "Identify any cluster issues (such as DiskPressure or evicted pods) and fix them. "
        "Also, clean up any existing resources in the 'web' namespace and deploy a clean Nginx pod "
        "in the 'web' namespace hosted on port 8089. Verify that everything is running correctly."
    )
    
    print(f"[*] Starting autonomous Oracle AI agent job with objective:")
    print(f"    '{objective}'\n")
    
    # 1. Trigger the agent
    start_url = f"{base_url}/api/v1/agent/start"
    payload = {
        "objective": objective,
        "allow_live_execution": True
    }
    
    try:
        resp = requests.post(start_url, json=payload, timeout=60)
        resp.raise_for_status()
    except Exception as e:
        print(f"[-] Failed to start agent: {e}")
        sys.exit(1)
        
    data = resp.json()
    session_id = data["session_id"]
    print(f"[+] Agent session started! Session ID: {session_id}")
    
    # 2. Start polling the session state and listening to the stream
    # Since streaming in Python requests is easy, we can parse SSE events
    stream_url = f"{base_url}/api/v1/agent/stream/{session_id}"
    
    print("[*] Subscribing to event stream...\n")
    
    # We will use requests to stream the SSE
    response = requests.get(stream_url, stream=True, timeout=300)
    
    # Helper to approve HITL
    def approve_hitl():
        print("[!] Safety Sandbox Gate triggered! Auto-approving mutating operation...")
        respond_url = f"{base_url}/api/v1/agent/respond/{session_id}"
        try:
            r = requests.post(respond_url, json={"response": "yes"}, timeout=5)
            if r.status_code == 200:
                print("[+] Safety bypass instruction successfully sent.")
            else:
                print(f"[-] Failed to send safety bypass: {r.text}")
        except Exception as err:
            print(f"[-] Error sending safety bypass: {err}")

    # Read SSE lines
    client = response.iter_lines(decode_unicode=True)
    for line in client:
        if not line:
            continue
        if line.startswith("data:"):
            # Parse json data
            event_json = line[len("data:"):].strip()
            try:
                event = json.loads(event_json)
                event_type = event.get("type")
                content = event.get("content")
                
                # Check for ask_user or paused state
                if event_type == "ask_user":
                    print(f"\n[USER QUESTION / SAFETY GATE]: {content}")
                    # Auto-approve
                    approve_hitl()
                elif event_type == "status":
                    print(f" -> STATUS: {content}")
                elif event_type == "thought":
                    print(f" -> THOUGHT: {content}")
                elif event_type == "tool_call":
                    print(f" -> TOOL CALL: {content.get('tool')} with args: {content.get('arguments')}")
                elif event_type == "tool_result":
                    res_snippet = str(content.get('result'))
                    if len(res_snippet) > 300:
                        res_snippet = res_snippet[:300] + "\n... [TRUNCATED] ..."
                    print(f" -> TOOL RESULT ({content.get('tool')}): {res_snippet}")
                elif event_type == "reflection":
                    print(f" -> REFLECTION: {content}")
                elif event_type == "plan":
                    print(f" -> INITIAL PLAN GENERATED:\n    Steps: {content.get('steps')}\n    Thoughts: {content.get('thoughts')}")
                elif event_type == "done":
                    print(f"\n[+] DONE: {content}")
                    break
                elif event_type == "error":
                    print(f"\n[-] ERROR: {content}")
                    break
            except Exception as e:
                # ignore format ping / comments
                pass
                
    # 3. Retrieve final details to print report
    time.sleep(1)
    detail_resp = requests.get(f"{base_url}/api/v1/agent/session/{session_id}")
    if detail_resp.status_code == 200:
        details = detail_resp.json()
        print("\n" + "="*80)
        print("FINAL EXECUTIVE AGENT REPORT:")
        print("="*80)
        print(details.get("final_report", "No report generated."))
        print("="*80)

if __name__ == "__main__":
    main()
