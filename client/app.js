const usernameInput=document.getElementById("username");
const connectBtn=document.getElementById("connectBtn");
const statusDot=document.getElementById("statusDot");
const statusText=document.getElementById("statusText");
const identityHint=document.getElementById("identityHint");
const messages=document.getElementById("messages");
const messageForm=document.getElementById("messageForm");
const messageInput=document.getElementById("messageInput");
const sendBtn=document.getElementById("sendBtn");

let connected=false;
let currentUsername="";

function formatTime(value=new Date()){
  return new Date(value).toLocaleTimeString([],{hour:"2-digit",minute:"2-digit"});
}

function scrollToBottom(){messages.scrollTop=messages.scrollHeight}

function addSystemMessage(text){
  const wrapper=document.createElement("div");
  wrapper.className="system-message";
  const span=document.createElement("span");
  span.textContent=text;
  wrapper.appendChild(span);
  messages.appendChild(wrapper);
  scrollToBottom();
}

function addMessage({sender,text,timestamp,outgoing=false}){
  const row=document.createElement("div");
  row.className=`message-row ${outgoing?"outgoing":"incoming"}`;
  const bubble=document.createElement("div");
  bubble.className="message-bubble";
  const meta=document.createElement("div");
  meta.className="message-meta";
  const senderEl=document.createElement("strong");
  senderEl.textContent=sender;
  const timeEl=document.createElement("span");
  timeEl.textContent=formatTime(timestamp);
  const textEl=document.createElement("p");
  textEl.className="message-text";
  textEl.textContent=text;
  meta.append(senderEl,timeEl);
  bubble.append(meta,textEl);
  row.appendChild(bubble);
  messages.appendChild(row);
  scrollToBottom();
}

function setConnectionState(isConnected){
  connected=isConnected;
  statusDot.classList.toggle("connected",connected);
  statusDot.classList.toggle("disconnected",!connected);
  statusText.textContent=connected?"Connected":"Disconnected";
  messageInput.disabled=!connected;
  sendBtn.disabled=!connected;
  connectBtn.textContent=connected?"Disconnect":"Connect";
  usernameInput.disabled=connected;
  identityHint.textContent=connected?`Connected as ${currentUsername}`:"Enter a name, then connect.";
  if(connected)messageInput.focus();
}

/* YASSIN REPLACES THESE THREE DEMO FUNCTIONS */
async function networkConnect(username){
  await new Promise(resolve=>setTimeout(resolve,250));
  return true;
}
function networkDisconnect(){}
function networkSend(message){
  console.log("Outgoing network message:",message);
  setTimeout(()=>{
    receiveNetworkMessage({
      sender:"Demo Client",
      text:`Received: ${message.text}`,
      timestamp:new Date().toISOString()
    });
  },700);
}

/* Yassin calls this when a real message arrives */
function receiveNetworkMessage(message){
  if(!message||!message.text)return;
  addMessage({
    sender:message.sender||"Unknown",
    text:message.text,
    timestamp:message.timestamp||new Date().toISOString(),
    outgoing:false
  });
}

window.receiveNetworkMessage=receiveNetworkMessage;
window.setConnectionState=setConnectionState;

connectBtn.addEventListener("click",async()=>{
  if(connected){
    networkDisconnect();
    setConnectionState(false);
    addSystemMessage("Disconnected.");
    return;
  }

  const name=usernameInput.value.trim();
  if(!name){
    identityHint.textContent="Enter your name first.";
    usernameInput.focus();
    return;
  }

  connectBtn.disabled=true;
  connectBtn.textContent="Connecting...";

  try{
    currentUsername=name;
    const ok=await networkConnect(currentUsername);
    if(!ok)throw new Error("Connection failed");
    setConnectionState(true);
    addSystemMessage(`${currentUsername} joined the chat.`);
  }catch(e){
    currentUsername="";
    setConnectionState(false);
    identityHint.textContent="Could not connect to the server.";
  }finally{
    connectBtn.disabled=false;
  }
});

messageForm.addEventListener("submit",event=>{
  event.preventDefault();
  if(!connected)return;

  const text=messageInput.value.trim();
  if(!text)return;

  const message={
    type:"message",
    sender:currentUsername,
    text,
    timestamp:new Date().toISOString()
  };

  addMessage({...message,outgoing:true});
  networkSend(message);
  messageInput.value="";
  messageInput.focus();
});
