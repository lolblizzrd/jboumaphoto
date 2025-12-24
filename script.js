function scrollToSection(sectionId) {
    document.getElementById(sectionId).scrollIntoView({
        behavior: "smooth"
    });
}

function bookNow() {
    alert("Booking coming soon! Contact me to schedule a session.");
}

function copyEmail() {
    const email = "yourname@email.com";
    navigator.clipboard.writeText(email);
    alert("Email copied to clipboard!");
}
function openLightbox(src) {
    const lightbox = document.getElementById("lightbox");
    const lightboxImg = document.getElementById("lightbox-img");
    lightboxImg.src = src;
    lightbox.style.display = "flex";
}

function closeLightbox() {
    document.getElementById("lightbox").style.display = "none";
}
