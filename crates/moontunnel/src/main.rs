//! MoonBrowser's tunnel. The browser starts it when a space that goes through Tor is first used, writes it a word on its first line, and
//! ends it by going away (its input closes). It answers with where its door is, then how far Tor has come:
//!
//! ```text
//! moontunnel tor <folder for Tor's state>      (stdin: the word)
//! door 127.0.0.1:50731
//! tor 35
//! tor 100
//! ```
//!
//! Each space goes out through circuits of its own (the user name it gives is its space), so sites cannot tie two spaces together by the
//! exit they share. Names are resolved by Tor, never by this PC. Nothing listens beyond this PC.
#![cfg_attr(not(test), windows_subsystem = "windows")]

mod socks;

use arti_client::{IsolationToken, StreamPrefs, TorClient, TorClientConfig, config::TorClientConfigBuilder};
use futures::StreamExt;
use std::collections::HashMap;
use std::sync::{Arc, Mutex};
use tokio::io::{AsyncBufReadExt, AsyncWriteExt, BufReader};
use tokio::net::{TcpListener, TcpStream};

/// The way out: Tor, or straight out (only for the tests of the door itself).
#[derive(Clone)]
enum Way {
    Tor(Arc<TorClient<tor_rtcompat::PreferredRuntime>>),
    /// Straight out, or every connection to one place: only in builds for testing, so the browser's tests need no Tor.
    Direct(Option<String>),
}

#[derive(Clone)]
struct Door {
    word: Arc<String>,
    way: Way,
    spaces: Arc<Mutex<HashMap<String, IsolationToken>>>,
}

impl Door {
    async fn serve(self, mut s: TcpStream) {
        let ask = match socks::hear(&mut s, &self.word).await {
            Ok(a) => a,
            Err(_) => return,
        };
        match &self.way {
            Way::Direct(to) => match match to {
                Some(to) => TcpStream::connect(to.as_str()).await,
                None => TcpStream::connect((ask.host.as_str(), ask.port)).await,
            } {
                Ok(mut out) => {
                    if socks::answer(&mut s, socks::OK).await.is_ok() {
                        let _ = tokio::io::copy_bidirectional(&mut s, &mut out).await;
                    }
                }
                Err(_) => drop(socks::answer(&mut s, socks::UNREACHABLE).await),
            },
            Way::Tor(tor) => {
                let mut prefs = StreamPrefs::new();
                let token = *self.spaces.lock().unwrap().entry(ask.who.clone()).or_insert_with(IsolationToken::new);
                prefs.set_isolation(token);
                // (a name is sent to the exit as it is; this PC never looks it up)
                match tor.connect_with_prefs((ask.host.as_str(), ask.port), &prefs).await {
                    Ok(mut out) => {
                        if socks::answer(&mut s, socks::OK).await.is_ok() {
                            let _ = tokio::io::copy_bidirectional(&mut s, &mut out).await;
                        }
                    }
                    Err(e) => {
                        eprintln!("tunnel: {}:{}: {e}", ask.host, ask.port);
                        let _ = socks::answer(&mut s, if e.to_string().contains("refused") { socks::REFUSED } else { socks::FAILED }).await;
                    }
                }
            }
        }
        let _ = s.shutdown().await;
    }
}

/// Opens the door on this PC and lets in what comes, until `end` is said.
async fn open(word: String, way: Way) -> std::io::Result<(std::net::SocketAddr, tokio::task::JoinHandle<()>)> {
    let l = TcpListener::bind("127.0.0.1:0").await?;
    let at = l.local_addr()?;
    let door = Door { word: Arc::new(word), way, spaces: Arc::default() };
    let task = tokio::spawn(async move {
        while let Ok((s, from)) = l.accept().await {
            if !from.ip().is_loopback() {
                continue;
            }
            let _ = s.set_nodelay(true);
            tokio::spawn(door.clone().serve(s));
        }
    });
    Ok((at, task))
}

fn config(state: &std::path::Path) -> Result<TorClientConfig, String> {
    TorClientConfigBuilder::from_directories(state.join("state"), state.join("cache")).build().map_err(|e| e.to_string())
}

#[tokio::main]
async fn main() {
    let args: Vec<String> = std::env::args().skip(1).collect();
    let mut input = BufReader::new(tokio::io::stdin()).lines();
    let word = input.next_line().await.ok().flatten().unwrap_or_default();
    if word.len() < 16 {
        eprintln!("tunnel: the first line must be the word, 16 characters or more");
        std::process::exit(2);
    }
    let way = match args.first().map(String::as_str) {
        Some("tor") if !(cfg!(debug_assertions) && std::env::var("MOONTUNNEL_WAY").as_deref() == Ok("direct")) => {
            let Some(state) = args.get(1) else {
                eprintln!("usage: moontunnel tor <folder>");
                std::process::exit(2);
            };
            let cfg = match config(std::path::Path::new(state)) {
                Ok(c) => c,
                Err(e) => {
                    eprintln!("tunnel: {e}");
                    std::process::exit(1);
                }
            };
            match TorClient::builder().config(cfg).create_unbootstrapped() {
                Ok(t) => Way::Tor(t),
                Err(e) => {
                    eprintln!("tunnel: {e}");
                    std::process::exit(1);
                }
            }
        }
        _ if cfg!(debug_assertions) && std::env::var("MOONTUNNEL_WAY").as_deref() == Ok("direct") => Way::Direct(std::env::var("MOONTUNNEL_TO").ok()),
        _ => {
            eprintln!("usage: moontunnel tor <folder>");
            std::process::exit(2);
        }
    };
    let (at, _task) = match open(word, way.clone()).await {
        Ok(x) => x,
        Err(e) => {
            eprintln!("tunnel: {e}");
            std::process::exit(1);
        }
    };
    say(&format!("door {at}")).await;
    if let Way::Tor(tor) = way {
        let mut events = tor.bootstrap_events();
        tokio::spawn(async move {
            let mut last = u32::MAX;
            while let Some(s) = events.next().await {
                let k = (s.as_frac() * 100.).round() as u32;
                if k != last {
                    last = k;
                    say(&format!("tor {k}")).await;
                }
            }
        });
        let t = tor.clone();
        tokio::spawn(async move {
            if let Err(e) = t.bootstrap().await {
                say(&format!("tor failed {e}")).await;
            }
        });
    }
    // the browser went away: so does the tunnel
    while let Ok(Some(_)) = input.next_line().await {}
}

async fn say(line: &str) {
    let mut o = tokio::io::stdout();
    let _ = o.write_all(format!("{line}\n").as_bytes()).await;
    let _ = o.flush().await;
}

#[cfg(test)]
mod tests {
    use super::*;
    use tokio::io::AsyncReadExt;

    async fn through(door: std::net::SocketAddr, who: &str, word: &str, host: &str, port: u16, send: &[u8]) -> (u8, Vec<u8>) {
        let mut s = TcpStream::connect(door).await.unwrap();
        let mut v = vec![5, 1, 2, 1, who.len() as u8];
        v.extend(who.as_bytes());
        v.push(word.len() as u8);
        v.extend(word.as_bytes());
        // (one step at a time, waiting for each answer, as a browser does)
        s.write_all(&v).await.unwrap();
        let mut head = [0u8; 4];
        s.read_exact(&mut head).await.unwrap();
        if head[3] != 0 {
            return (255, vec![]);
        }
        let mut v = vec![5, 1, 0, 3, host.len() as u8];
        v.extend(host.as_bytes());
        v.extend(port.to_be_bytes());
        s.write_all(&v).await.unwrap();
        let mut r = [0u8; 10];
        s.read_exact(&mut r).await.unwrap();
        if r[1] != 0 {
            return (r[1], vec![]);
        }
        s.write_all(send).await.unwrap();
        let mut back = vec![];
        let _ = tokio::time::timeout(std::time::Duration::from_secs(20), s.read_to_end(&mut back)).await;
        (0, back)
    }

    #[tokio::test]
    async fn the_door_lets_the_browser_through_and_no_one_else() {
        // a little server on this PC to go to
        let l = TcpListener::bind("127.0.0.1:0").await.unwrap();
        let port = l.local_addr().unwrap().port();
        tokio::spawn(async move {
            while let Ok((mut s, _)) = l.accept().await {
                tokio::spawn(async move {
                    let mut b = [0u8; 5];
                    s.read_exact(&mut b).await.unwrap();
                    s.write_all(&[b"echo:".as_slice(), &b].concat()).await.unwrap();
                });
            }
        });
        let (door, _t) = open("a-word-of-sixteen+".into(), Way::Direct(None)).await.unwrap();
        assert!(door.ip().is_loopback());
        assert_eq!(through(door, "space-1", "a-word-of-sixteen+", "localhost", port, b"hello").await, (0, b"echo:hello".to_vec()));
        assert_eq!(through(door, "space-1", "a-wrong-word-----", "localhost", port, b"hello").await.0, 255);
        assert_eq!(through(door, "space-1", "a-word-of-sixteen+", "localhost", 1, b"hello").await.0, socks::UNREACHABLE);
    }

    /// Through the real Tor network: what check.torproject.org says about where the request came from.
    #[tokio::test]
    #[ignore = "goes out through the Tor network"]
    async fn out_through_tor() {
        let dir = std::env::temp_dir().join(format!("moontunnel-{}", std::process::id()));
        let tor = TorClient::builder().config(config(&dir).unwrap()).create_unbootstrapped().unwrap();
        tor.bootstrap().await.unwrap();
        let (door, _t) = open("a-word-of-sixteen+".into(), Way::Tor(tor)).await.unwrap();
        // as the browser would: through the door, then TLS with the site itself
        let mut s = TcpStream::connect(door).await.unwrap();
        let mut v = vec![5, 1, 2, 1, 7];
        v.extend(b"space-1");
        v.push(18);
        v.extend(b"a-word-of-sixteen+");
        s.write_all(&v).await.unwrap();
        let mut head = [0u8; 4];
        s.read_exact(&mut head).await.unwrap();
        let host = "check.torproject.org";
        let mut v = vec![5, 1, 0, 3, host.len() as u8];
        v.extend(host.as_bytes());
        v.extend(443u16.to_be_bytes());
        s.write_all(&v).await.unwrap();
        let mut r = [0u8; 10];
        s.read_exact(&mut r).await.unwrap();
        assert_eq!(r[1], 0);
        let tls = tokio_native_tls::TlsConnector::from(tokio_native_tls::native_tls::TlsConnector::new().unwrap());
        let mut t = tls.connect(host, s).await.unwrap();
        t.write_all(b"GET /api/ip HTTP/1.0\r\nHost: check.torproject.org\r\n\r\n").await.unwrap();
        let mut back = vec![];
        let _ = t.read_to_end(&mut back).await;
        let text = String::from_utf8_lossy(&back);
        assert!(text.contains("\"IsTor\":true"), "{text}");
        let _ = std::fs::remove_dir_all(dir);
    }
}
