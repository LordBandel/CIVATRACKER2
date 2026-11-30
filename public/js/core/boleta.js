
export function descargarBoleta(envio) {

    if (!envio?.boleta_pdf || !envio?.codigo) {

        throw new Error(
            'No se recibió la constancia PDF.'
        );

    }

    // Convertir Base64 a bytes.

    const bytes = Uint8Array.from(

        atob(envio.boleta_pdf),

        c => c.charCodeAt(0)

    );

    // Crear el PDF temporal en el navegador.

    const archivo = new Blob(

        [bytes],

        {
            type: 'application/pdf'
        }

    );

    const url = URL.createObjectURL(archivo);

    const enlace = document.createElement('a');

    enlace.href = url;

    enlace.download =
        `Boleta-${envio.codigo}.pdf`;

    document.body.appendChild(enlace);

    try {

        enlace.click();

    } finally {

        enlace.remove();

        setTimeout(() => {

            URL.revokeObjectURL(url);

        }, 60000);

    }
}
