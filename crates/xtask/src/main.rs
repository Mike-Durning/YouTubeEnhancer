// Oxc and ZIP pipeline adapted from Tab Unloader under MPL-2.0.
mod release;
use oxc::{
    allocator::Allocator,
    codegen::Codegen,
    parser::Parser,
    semantic::SemanticBuilder,
    span::SourceType,
    transformer::{TransformOptions, Transformer},
};
use std::{
    env, fs,
    io::{Read, Write},
    path::Path,
    process::Command,
};
use zip::{write::SimpleFileOptions, CompressionMethod, ZipArchive, ZipWriter};
const FILES: [&str; 15] = [
    "manifest.json",
    "watch.css",
    "quality.js",
    "captions.js",
    "watch.js",
    "glow.js",
    "lighting.js",
    "theme.js",
    "preferences.js",
    "popup.js",
    "updates.js",
    "popup.html",
    "popup.css",
    "light.svg",
    "watch_policy.wasm",
];
fn compile(name: &str, dir: &str) {
    let input = format!("extension/{name}.ts");
    let path = Path::new(&input);
    let src = fs::read_to_string(path).unwrap();
    let alloc = Allocator::default();
    let parse = Parser::new(&alloc, &src, SourceType::from_path(path).unwrap()).parse();
    assert!(parse.errors.is_empty(), "{:?}", parse.errors);
    let mut ast = parse.program;
    let semantic = SemanticBuilder::new()
        .with_check_syntax_error(true)
        .build(&ast);
    assert!(semantic.errors.is_empty(), "{:?}", semantic.errors);
    let output = Transformer::new(&alloc, path, &TransformOptions::default())
        .build_with_scoping(semantic.semantic.into_scoping(), &mut ast);
    assert!(output.errors.is_empty(), "{:?}", output.errors);
    let mut code = Codegen::new().build(&ast).code;
    if name == "glow" {
        let shader = fs::read_to_string("extension/edges.wgsl").unwrap();
        code.insert_str(
            0,
            &format!(
                "const edgeShader = {};\n",
                serde_json::to_string(&shader).unwrap()
            ),
        );
    }
    assert!(
        !code.contains("import ") && !code.contains("export "),
        "expected plain script"
    );
    fs::write(format!("{dir}/{name}.js"), code).unwrap();
}
fn main() -> std::io::Result<()> {
    env::set_current_dir(Path::new(env!("CARGO_MANIFEST_DIR")).join("../.."))?;
    let task = env::args().nth(1).unwrap_or("build".into());
    assert!(matches!(
        task.as_str(),
        "build" | "package" | "verify" | "publish"
    ));
    let dir = "dist/unpacked";
    let version = release::version()?;
    let xpi = &format!("dist/YouTubeEnhancer-{version}.xpi");
    if task != "verify" {
        assert!(Command::new(env!("CARGO"))
            .args([
                "build",
                "--locked",
                "--release",
                "-p",
                "watch-policy",
                "--target",
                "wasm32-unknown-unknown"
            ])
            .status()?
            .success());
        fs::create_dir_all(dir)?;
        fs::copy(
            "target/wasm32-unknown-unknown/release/watch_policy.wasm",
            format!("{dir}/watch_policy.wasm"),
        )?;
        for name in [
            "manifest.json",
            "watch.css",
            "popup.html",
            "popup.css",
            "light.svg",
        ] {
            fs::copy(format!("extension/{name}"), format!("{dir}/{name}"))?;
        }
        for name in [
            "quality",
            "captions",
            "watch",
            "glow",
            "lighting",
            "theme",
            "preferences",
            "popup",
            "updates",
        ] {
            compile(name, dir);
        }
        if task == "build" {
            return Ok(());
        }
        let mut zip = ZipWriter::new(fs::File::create(xpi)?);
        for file in FILES {
            zip.start_file(
                file,
                SimpleFileOptions::default().compression_method(CompressionMethod::Stored),
            )?;
            zip.write_all(&fs::read(format!("{dir}/{file}"))?)?;
        }
        zip.finish()?;
    }
    let mut zip = ZipArchive::new(fs::File::open(xpi)?)?;
    assert_eq!(zip.len(), FILES.len());
    for file in FILES {
        let mut buf = vec![];
        zip.by_name(file)?.read_to_end(&mut buf)?;
        assert_eq!(buf, fs::read(format!("{dir}/{file}"))?);
    }
    release::feed(&version, xpi, task == "verify")?;
    if task == "publish" {
        release::publish(&version, xpi)?;
    }
    println!("Verified {} bytes", fs::metadata(xpi)?.len());
    Ok(())
}
