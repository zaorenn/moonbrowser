//! SOCKS5 (RFC 1928, 1929), as much as a browser needs: CONNECT, by name or address, behind a user name and a password. The name says
//! which space asks (spaces never share a way out), the password is the word the browser gave at start: nothing else on this PC gets in.

use tokio::io::{AsyncReadExt, AsyncWriteExt};

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Ask {
    /// Who asks: the space.
    pub who: String,
    pub host: String,
    pub port: u16,
}

#[derive(Debug, PartialEq, Eq)]
pub enum No {
    /// Not SOCKS5, or not what was agreed.
    Talk,
    /// The wrong word.
    Word,
    /// Something other than CONNECT.
    Command,
}

pub const OK: u8 = 0;
pub const FAILED: u8 = 1;
pub const UNREACHABLE: u8 = 4;
pub const REFUSED: u8 = 5;

/// The greeting and the request; the reply is the caller's, once it knows how the connection went.
pub async fn hear<S: AsyncReadExt + AsyncWriteExt + Unpin>(s: &mut S, word: &str) -> Result<Ask, No> {
    let mut b = [0u8; 2];
    s.read_exact(&mut b).await.map_err(|_| No::Talk)?;
    if b[0] != 5 {
        return Err(No::Talk);
    }
    let mut methods = vec![0u8; b[1] as usize];
    s.read_exact(&mut methods).await.map_err(|_| No::Talk)?;
    if !methods.contains(&2) {
        let _ = s.write_all(&[5, 0xFF]).await;
        return Err(No::Word);
    }
    s.write_all(&[5, 2]).await.map_err(|_| No::Talk)?;
    // user name and password
    let mut v = [0u8; 2];
    s.read_exact(&mut v).await.map_err(|_| No::Talk)?;
    let mut who = vec![0u8; v[1] as usize];
    s.read_exact(&mut who).await.map_err(|_| No::Talk)?;
    let mut n = [0u8; 1];
    s.read_exact(&mut n).await.map_err(|_| No::Talk)?;
    let mut pass = vec![0u8; n[0] as usize];
    s.read_exact(&mut pass).await.map_err(|_| No::Talk)?;
    if v[0] != 1 || !same(&pass, word.as_bytes()) {
        let _ = s.write_all(&[1, 1]).await;
        return Err(No::Word);
    }
    s.write_all(&[1, 0]).await.map_err(|_| No::Talk)?;
    // the request
    let mut r = [0u8; 4];
    s.read_exact(&mut r).await.map_err(|_| No::Talk)?;
    if r[0] != 5 {
        return Err(No::Talk);
    }
    let host = match r[3] {
        1 => {
            let mut a = [0u8; 4];
            s.read_exact(&mut a).await.map_err(|_| No::Talk)?;
            std::net::Ipv4Addr::from(a).to_string()
        }
        3 => {
            let mut l = [0u8; 1];
            s.read_exact(&mut l).await.map_err(|_| No::Talk)?;
            let mut h = vec![0u8; l[0] as usize];
            s.read_exact(&mut h).await.map_err(|_| No::Talk)?;
            String::from_utf8(h).map_err(|_| No::Talk)?
        }
        4 => {
            let mut a = [0u8; 16];
            s.read_exact(&mut a).await.map_err(|_| No::Talk)?;
            std::net::Ipv6Addr::from(a).to_string()
        }
        _ => return Err(No::Talk),
    };
    let mut p = [0u8; 2];
    s.read_exact(&mut p).await.map_err(|_| No::Talk)?;
    if r[1] != 1 {
        let _ = answer(s, 7).await;
        return Err(No::Command);
    }
    Ok(Ask { who: String::from_utf8_lossy(&who).into_owned(), host, port: u16::from_be_bytes(p) })
}

/// The reply to a request (the bound address is of no use to a browser, so it is left empty).
pub async fn answer<S: AsyncWriteExt + Unpin>(s: &mut S, code: u8) -> std::io::Result<()> {
    s.write_all(&[5, code, 0, 1, 0, 0, 0, 0, 0, 0]).await
}

/// Compares in the same time whatever the bytes are.
fn same(a: &[u8], b: &[u8]) -> bool {
    a.len() == b.len() && a.iter().zip(b).fold(0u8, |d, (x, y)| d | (x ^ y)) == 0
}

#[cfg(test)]
mod tests {
    use super::*;
    use tokio::io::duplex;

    async fn ask(bytes: Vec<u8>, word: &str) -> (Result<Ask, No>, Vec<u8>) {
        let (mut a, mut b) = duplex(4096);
        a.write_all(&bytes).await.unwrap();
        let got = hear(&mut b, word).await;
        drop(b);
        let mut back = vec![];
        a.read_to_end(&mut back).await.unwrap();
        (got, back)
    }
    fn hello(who: &str, pass: &str, addr: &[u8]) -> Vec<u8> {
        let mut v = vec![5, 1, 2, 1, who.len() as u8];
        v.extend(who.as_bytes());
        v.push(pass.len() as u8);
        v.extend(pass.as_bytes());
        v.extend([5, 1, 0]);
        v.extend(addr);
        v
    }

    #[tokio::test]
    async fn a_name_with_the_right_word_gets_through() {
        let mut addr = vec![3, 11];
        addr.extend(b"example.com");
        addr.extend(443u16.to_be_bytes());
        let (got, back) = ask(hello("space-2", "w0rd", &addr), "w0rd").await;
        assert_eq!(got, Ok(Ask { who: "space-2".into(), host: "example.com".into(), port: 443 }));
        assert_eq!(back, [5, 2, 1, 0]);
    }

    #[tokio::test]
    async fn addresses_too() {
        let (got, _) = ask(hello("a", "w", &[1, 93, 184, 216, 34, 0, 80]), "w").await;
        assert_eq!(got.unwrap().host, "93.184.216.34");
        let mut v6 = vec![4];
        v6.extend(std::net::Ipv6Addr::LOCALHOST.octets());
        v6.extend(80u16.to_be_bytes());
        assert_eq!(ask(hello("a", "w", &v6), "w").await.0.unwrap().host, "::1");
    }

    #[tokio::test]
    async fn the_wrong_word_or_none_is_refused() {
        let (got, back) = ask(hello("a", "nope", &[1, 1, 1, 1, 1, 0, 80]), "w0rd").await;
        assert_eq!(got, Err(No::Word));
        assert_eq!(back, [5, 2, 1, 1]);
        // (no user name offered: no way in)
        let (got, back) = ask(vec![5, 1, 0], "w0rd").await;
        assert_eq!(got, Err(No::Word));
        assert_eq!(back, [5, 0xFF]);
        assert_eq!(ask(vec![4, 1, 0, 80, 1, 1, 1, 1, 0], "w").await.0, Err(No::Talk));
    }

    #[tokio::test]
    async fn only_connect() {
        let mut v = hello("a", "w", &[1, 1, 1, 1, 1, 0, 80]);
        let at = v.len() - 9;
        v[at] = 3; // UDP ASSOCIATE
        let (got, back) = ask(v, "w").await;
        assert_eq!(got, Err(No::Command));
        assert_eq!(&back[4..6], [5, 7]);
    }
}
