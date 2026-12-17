// The icon and the name Windows shows, with the crate's own version in the version resource.
fn main() {
    println!("cargo:rerun-if-changed=moonbrowser.rc");
    println!("cargo:rerun-if-changed=moon/engine/main-window.ico");
    if std::env::var("CARGO_CFG_TARGET_OS").as_deref() != Ok("windows") {
        return;
    }
    let out = std::path::PathBuf::from(std::env::var("OUT_DIR").unwrap());
    let dir = std::path::PathBuf::from(std::env::var("CARGO_MANIFEST_DIR").unwrap());
    let ver = std::env::var("CARGO_PKG_VERSION").unwrap();
    let n: Vec<u32> = ver.split(['.', '-', '+']).take(3).map(|p| p.parse().unwrap_or(0)).collect();
    let rc = std::fs::read_to_string(dir.join("moonbrowser.rc")).unwrap()
        .replace("0,1,0,0", &format!("{},{},{},0", n[0], n[1], n[2]))
        .replace("\"0.1.0\"", &format!("\"{ver}\""))
        .replace("ICON.ico", &dir.join("moon/engine/main-window.ico").display().to_string().replace('\\', "/"));
    std::fs::write(out.join("moonbrowser.rc"), rc).unwrap();
    embed_resource::compile(out.join("moonbrowser.rc"), embed_resource::NONE).manifest_required().unwrap();
}
